import { fnv1a, rand01 } from './rand';
import { analyze } from './words';
import type { MarkerMode } from '../settings';

const CELL = 64;
const gkey = (c: number, r: number) => (c + 1024) * 1048576 + (r + 1024);
type Style = 'box' | 'cyan' | 'bold' | 'orange' | 'magenta' | 'green' | 'pink' | 'yellow';
const STYLES: [Style, number][] = [
  ['box', 0.25],
  ['cyan', 0.45],
  ['yellow', 0.6],
  ['bold', 0.69],
  ['orange', 0.79],
  ['magenta', 0.86],
  ['green', 0.93],
  ['pink', 1],
];
const SHAPED = new Set<string>(['box', 'cyan', 'orange', 'magenta', 'yellow']);
const ALL_MARK_CLASSES = ['m-box', 'm-cyan', 'm-bold', 'm-orange', 'm-magenta', 'm-green', 'm-pink', 'm-yellow', 'km-num', 'km-unit', 'm-model'];

export interface MarkStats {
  marked: number;
  total: number;
  counts: { pink: number; cyan: number; yellow: number; orange: number };
}

interface Pending { el: HTMLElement; i: number; cls: string; at: number; pop: boolean }
export interface EngineOptions { reflow: boolean }

export class MarkEngine {
  density = 0.48;
  markerMode: MarkerMode = 'mix';
  /** fired whenever a word gets marked (by the spider or by a click) */
  onMark: ((cls: string, source: 'spider' | 'paint') => void) | null = null;
  modelName: string | null = null;
  private seed: number;
  private spans: HTMLElement[] = [];
  private n = 0;
  private ids = new Int32Array(0);            // stable per-word id (data-i): makes marking deterministic even when pages load lazily
  private block = new Int32Array(0);
  private bRange = new Map<number, [number, number]>();
  private cx = new Float32Array(0); private cy = new Float32Array(0); private broken = new Uint8Array(0);
  private state = new Uint8Array(0); private meaningful: Uint8Array = new Uint8Array(0); private kind: Uint8Array = new Uint8Array(0);
  private applied: (string | undefined)[] = [];
  private texts: string[] = []; private cite: boolean[] = [];
  private grid = new Map<number, number[]>();
  private pending: Pending[] = [];
  private pops: { el: HTMLElement; pe: HTMLElement; until: number }[] = [];
  private history: HTMLElement[] = [];
  private armed = false;
  private lock: { x: number; y: number } | null = null;
  private modelDone = false;
  dirtyStats = true;

  constructor(private page: HTMLElement, paperId: string, private title: string, private opts: EngineOptions = { reflow: true }) {
    this.seed = fnv1a(paperId);
    this.rebuild();
  }

  /** (Re)collect the word spans. Words seen before keep their state and measured position; only new ones are measured. */
  rebuild() {
    const spans = Array.from(this.page.querySelectorAll<HTMLElement>('.w'));
    const prev = new Map<HTMLElement, number>();
    this.spans.forEach((s, i) => prev.set(s, i));
    const n = spans.length;
    const o = { ids: new Int32Array(n), block: new Int32Array(n), cx: new Float32Array(n), cy: new Float32Array(n), broken: new Uint8Array(n),
      state: new Uint8Array(n), applied: new Array<string | undefined>(n), texts: new Array<string>(n), cite: new Array<boolean>(n) };
    const fresh: number[] = [];
    for (let j = 0; j < n; j++) {
      const s = spans[j], k = prev.get(s);
      if (k === undefined) {
        fresh.push(j);
        o.ids[j] = Number(s.dataset.i ?? j);
        o.block[j] = Number((s.closest('[data-b]') as HTMLElement | null)?.dataset.b ?? -1);
        o.texts[j] = s.textContent ?? '';
        o.cite[j] = s.classList.contains('cite');
      } else {
        o.ids[j] = this.ids[k]; o.block[j] = this.block[k]; o.cx[j] = this.cx[k]; o.cy[j] = this.cy[k]; o.broken[j] = this.broken[k];
        o.state[j] = this.state[k]; o.applied[j] = this.applied[k]; o.texts[j] = this.texts[k]; o.cite[j] = this.cite[k];
      }
    }
    // pending marks refer to elements, so they survive a rebuild untouched
    this.spans = spans; this.n = n;
    this.ids = o.ids; this.block = o.block; this.cx = o.cx; this.cy = o.cy; this.broken = o.broken;
    this.state = o.state; this.applied = o.applied; this.texts = o.texts; this.cite = o.cite;
    this.bRange.clear();
    for (let i = 0; i < n; i++) {
      const r = this.bRange.get(this.block[i]);
      if (r) r[1] = i + 1; else this.bRange.set(this.block[i], [i, i + 1]);
    }
    const a = analyze(this.texts, this.cite, this.block, this.title);
    this.meaningful = a.meaningful; this.kind = a.kind; this.modelName = a.model;
    if (fresh.length) {
      const pr = this.page.getBoundingClientRect();
      for (const j of fresh) this.measureWord(j, pr);
    }
    this.rebuildGrid();
  }

  private measureWord(j: number, pr: DOMRect) {
    const rects = this.spans[j].getClientRects();
    if (!rects.length) { this.cx[j] = -1e7; this.cy[j] = -1e7; return; }
    const r = rects[0];
    this.cx[j] = r.left + r.width / 2 - pr.left;
    this.cy[j] = r.top + r.height / 2 - pr.top;
    this.broken[j] = rects.length > 1 ? 1 : 0;
  }
  private rebuildGrid() {
    this.grid.clear();
    for (let i = 0; i < this.n; i++) {
      const k = gkey(Math.floor(this.cx[i] / CELL), Math.floor(this.cy[i] / CELL));
      const cell = this.grid.get(k);
      if (cell) cell.push(i); else this.grid.set(k, [i]);
    }
  }
  /** Measure every word box again (call when the page width changes). */
  measure() {
    const pr = this.page.getBoundingClientRect();
    for (let i = 0; i < this.n; i++) this.measureWord(i, pr);
    this.rebuildGrid();
  }

  clear(x: number, y: number) {
    this.pending.length = 0;
    this.history.length = 0;
    for (const p of this.pops) { p.pe.remove(); p.el.classList.remove('popping'); }
    this.pops.length = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.applied[i];
      if (c) { this.spans[i].classList.remove(c, 'popping'); this.applied[i] = undefined; }
    }
    this.state.fill(0);
    const hadModel = this.modelDone;
    this.modelDone = false;
    if (hadModel && this.opts.reflow) this.measure();
    this.lock = { x, y };
    this.dirtyStats = true;
  }

  undo(count = 3) {
    let removed = 0;
    while (removed < count && this.history.length) {
      const el = this.history.pop()!;
      const idx = this.spans.indexOf(el);
      el.classList.remove(...ALL_MARK_CLASSES, 'popping');
      if (idx >= 0) {
        this.applied[idx] = undefined;
        this.state[idx] = 0;
      }
      removed++;
    }
    if (removed) this.dirtyStats = true;
  }

  paintElement(el: HTMLElement, now: number) {
    const idx = this.spans.indexOf(el);
    if (idx < 0) return;
    const prev = this.applied[idx];
    if (prev) el.classList.remove(prev);
    el.classList.remove(...ALL_MARK_CLASSES, 'popping');
    const style: Style = this.markerMode === 'mix'
      ? (STYLES.find(([, c]) => Math.random() < c) ?? STYLES[0])[0]
      : this.markerMode;
    const cls = 'm-' + style;
    this.state[idx] = 1;
    this.applied[idx] = cls;
    el.classList.add(cls);
    const histIdx = this.history.indexOf(el);
    if (histIdx >= 0) this.history.splice(histIdx, 1);
    this.history.push(el);
    if (SHAPED.has(style) && !this.broken[idx]) {
      el.classList.add('popping');
      const pe = document.createElement('i');
      pe.className = 'pop pp-' + style;
      el.appendChild(pe);
      this.pops.push({ el, pe, until: now + 130 });
    }
    this.dirtyStats = true;
    this.onMark?.(cls, 'paint');
  }

  getStats(): MarkStats {
    const counts = { pink: 0, cyan: 0, yellow: 0, orange: 0 };
    let marked = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.applied[i];
      if (!c) continue;
      marked++;
      if (c === 'm-pink') counts.pink++;
      else if (c === 'm-cyan') counts.cyan++;
      else if (c === 'm-yellow') counts.yellow++;
      else if (c === 'm-orange') counts.orange++;
    }
    this.dirtyStats = false;
    return { marked, total: this.n, counts };
  }

  update(bx: number, by: number, lh: number, now: number, speed: number) {
    if (this.pending.length) {
      let w = 0;
      for (const p of this.pending) { if (p.at <= now) this.apply(p, now); else this.pending[w++] = p; }
      this.pending.length = w;
    }
    if (this.pops.length) {
      let w = 0;
      for (const p of this.pops) {
        if (p.until <= now) { p.pe.remove(); p.el.classList.remove('popping'); } else this.pops[w++] = p;
      }
      this.pops.length = w;
    }
    if (!this.armed) { if (speed > 30) this.armed = true; else return; }
    if (this.lock) {
      if (Math.hypot(bx - this.lock.x, by - this.lock.y) < 1.5 * lh) return;
      this.lock = null;
    }
    const rx = 4.025 * lh, ry = 2.3 * lh;
    const c0 = Math.floor((bx - rx) / CELL), c1 = Math.floor((bx + rx) / CELL);
    const r0 = Math.floor((by - ry) / CELL), r1 = Math.floor((by + ry) / CELL);
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
      const cell = this.grid.get(gkey(c, r));
      if (!cell) continue;
      for (let k = 0; k < cell.length; k++) {
        const i = cell[k];
        if (this.state[i]) continue;
        const dx = (this.cx[i] - bx) / rx, dy = (this.cy[i] - by) / ry;
        if (dx * dx + dy * dy <= 1) this.reach(i, now);
      }
    }
  }

  private queue(i: number, cls: string, at: number, pop: boolean) {
    this.pending.push({ el: this.spans[i], i, cls, at, pop: pop && !this.broken[i] });
  }

  private reach(i: number, now: number) {
    this.state[i] = 1;
    const id = this.ids[i];
    const delay = rand01(this.seed, id, 4) * 70;
    const k = this.kind[i];
    if (k === 1) return this.queue(i, 'km-num', now + delay, false);
    if (k === 2) return this.queue(i, 'km-unit', now + delay, false);
    if (k === 3 && !this.modelDone) { this.modelDone = true; return this.queue(i, 'm-model', now + delay, false); }
    if (!this.meaningful[i]) return;
    if (rand01(this.seed, id, 1) >= this.density) return;
    const style: Style = this.markerMode === 'mix'
      ? (STYLES.find(([, c]) => rand01(this.seed, id, 2) < c) ?? STYLES[0])[0]
      : this.markerMode;
    if (style !== 'cyan') return this.queue(i, 'm-' + style, now + delay, SHAPED.has(style));
    // cyan run: 2-8 meaningful words in the same block, 28 ms apart
    const want = 2 + Math.floor(rand01(this.seed, id, 3) * 7);
    this.queue(i, 'm-cyan', now + delay, true);
    let marked = 1;
    for (let j = i + 1; j < this.n && marked < want; j++) {
      if (this.block[j] !== this.block[i] || this.state[j] || this.kind[j]) break;
      if (!this.meaningful[j]) continue; // filler stays plain
      this.state[j] = 1;
      this.queue(j, 'm-cyan', now + delay + marked * 28, true);
      marked++;
    }
  }

  private apply(p: Pending, now: number) {
    const el = p.el;
    if (!el.isConnected) return;
    // index may have shifted after a rebuild: keep the record keyed by element
    const idx = this.spans.indexOf(el) >= 0 && this.spans[p.i] === el ? p.i : this.spans.indexOf(el);
    if (idx >= 0) this.applied[idx] = p.cls;
    if (!this.history.includes(el)) this.history.push(el);
    this.dirtyStats = true;
    this.onMark?.(p.cls, 'spider');
    if (p.cls === 'm-model') return this.opts.reflow && idx >= 0 ? this.reflowModel(idx) : void el.classList.add('m-model');
    el.classList.add(p.cls);
    if (p.pop) {
      el.classList.add('popping');
      const pe = document.createElement('i');
      pe.className = 'pop pp-' + p.cls.slice(2);
      el.appendChild(pe);
      this.pops.push({ el, pe, until: now + 130 });
    }
  }

  /** The one mark that reflows text (flowing documents only): re-measure its paragraph and shift everything after it. */
  private reflowModel(i: number) {
    const el = this.spans[i];
    const blk = el.closest('[data-b]') as HTMLElement;
    const before = blk.getBoundingClientRect().bottom;
    el.classList.add('m-model');
    const after = blk.getBoundingClientRect().bottom;
    const range = this.bRange.get(this.block[i]);
    if (!range) return;
    const pr = this.page.getBoundingClientRect();
    for (let j = range[0]; j < range[1]; j++) this.measureWord(j, pr);
    const dy = after - before;
    if (Math.abs(dy) > 0.01) for (let j = range[1]; j < this.n; j++) this.cy[j] += dy;
    this.rebuildGrid();
  }
}
