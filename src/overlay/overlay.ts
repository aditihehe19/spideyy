/**
 * Floating spider for ordinary web pages (injected as a content script, or launched from the dev page).
 * Uses the shared Spider, and marks words with the CSS Custom Highlight API, so the page's own DOM is never modified.
 */
import { Spider } from '../spider/Spider';
import { fnv1a, rand01 } from '../marks/rand';
import { isMeaningful } from '../marks/words';
import { ACCESSORIES, SKINS } from '../fun/skins';

const ROOT_ID = '__spidey_overlay_root__';
const STYLE_ID = '__spidey_highlight_style__';
type Root = HTMLElement & { __spideyDestroy?: () => void };

// minimal typings for the Highlight API (not in every TS lib version)
interface Hl { add(r: Range): void; delete(r: Range): boolean; clear(): void }
interface HlRegistry { set(name: string, h: Hl): void; delete(name: string): boolean }
const HighlightCtor = (globalThis as unknown as { Highlight?: new () => Hl }).Highlight;
const registry = (globalThis as unknown as { CSS?: { highlights?: HlRegistry } }).CSS?.highlights;

const COLORS = { pink: '#ff6996', cyan: '#5ce1d6', yellow: '#ffd21f', orange: '#f47a49' } as const;
type Color = keyof typeof COLORS;
const COLOR_KEYS = Object.keys(COLORS) as Color[];
type Marker = 'mix' | Color;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hasExt = () => typeof chrome !== 'undefined' && !!chrome.runtime?.id;

interface Saved { speed?: number; density?: number; marker?: string; skin?: string; accessory?: string }
async function readSaved(): Promise<Saved> {
  try {
    if (hasExt() && chrome.storage?.local) {
      const o = await chrome.storage.local.get('spideySettings');
      if (o.spideySettings) return o.spideySettings as Saved;
    }
    return JSON.parse(localStorage.getItem('paper-crawler:settings') ?? '{}') as Saved;
  } catch { return {}; }
}

/** Toggle: a second call removes the spider. */
export async function toggleOverlay(): Promise<void> {
  const existing = document.getElementById(ROOT_ID) as Root | null;
  if (existing?.__spideyDestroy) { existing.__spideyDestroy(); return; }
  const saved = await readSaved();

  let marker: Marker = (saved.marker && (saved.marker === 'mix' || saved.marker in COLORS)) ? (saved.marker as Marker) : 'mix';
  let speed = clamp(saved.speed ?? 0.56, 0.1, 1);
  let density = clamp(saved.density ?? 0.48, 0.1, 0.9);
  let paused = false;
  let mouse: { x: number; y: number } | null = null;
  let lastWheel = -1e9;

  // ---------- highlights ----------
  const canMark = !!(HighlightCtor && registry);
  const highlights = new Map<Color, Hl>();
  const marks: { color: Color; range: Range }[] = [];
  const decided = new WeakMap<Node, Set<number>>();
  let styleEl: HTMLStyleElement | null = null;
  if (canMark) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = COLOR_KEYS.map((c) => `::highlight(spidey-${c}){background-color:${COLORS[c]};color:#14110f;}`).join('\n');
    (document.head ?? document.documentElement).appendChild(styleEl);
    for (const c of COLOR_KEYS) { const h = new HighlightCtor!(); highlights.set(c, h); registry!.set(`spidey-${c}`, h); }
  }

  // ---------- DOM ----------
  const host = document.createElement('div') as Root;
  host.id = ROOT_ID;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;';
  shadow.appendChild(canvas);
  const style = document.createElement('style');
  style.textContent = `
    .dock { position: fixed; right: 18px; bottom: 18px; pointer-events: auto; background: #fffaf0; color: #171311; border: 2.5px solid #171311; border-radius: 14px; box-shadow: 4px 4px 0 #171311; font: 700 12px/1.2 ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace; user-select: none; overflow: hidden; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding: 7px 10px; cursor: grab; max-width: min(720px, 94vw); }
    .row:active { cursor: grabbing; }
    .brand { display: inline-flex; align-items: center; gap: 6px; padding-right: 7px; border-right: 2px solid rgba(23,19,17,0.2); font-weight: 900; text-transform: uppercase; }
    .dot-brand { width: 9px; height: 9px; border-radius: 999px; background: #c21f1d; }
    .swatch { width: 17px; height: 17px; border-radius: 999px; border: 2px solid #14110f; cursor: pointer; padding: 0; }
    .swatch.on { box-shadow: 0 0 0 2px #fffaf0, 0 0 0 4px #14110f; }
    .btn { background: #fffaf0; color: #171311; border: 2px solid #171311; border-radius: 7px; padding: 3px 8px; font: 800 11px ui-monospace, monospace; cursor: pointer; box-shadow: 1.5px 1.5px 0 #171311; }
    .btn:hover, .btn:focus-visible { background: #ffd21f; outline: none; }
    .btn.on { background: #c21f1d; color: #fffaf0; }
    .sl { display: inline-flex; align-items: center; gap: 4px; }
    .sl input { width: 52px; accent-color: #c21f1d; cursor: pointer; }
    .count { opacity: 0.7; }
    .pill { display: none; padding: 6px 12px; background: #14110f; color: #fffaf0; font: 900 12px ui-monospace, monospace; border: 0; cursor: pointer; align-items: center; gap: 7px; }
    .pill .y { width: 9px; height: 9px; border-radius: 999px; background: #ffd21f; }
    .dock.min .row { display: none; }
    .dock.min .pill { display: inline-flex; }
    .note { padding: 0 10px 7px; font-weight: 600; font-size: 11px; color: #8a2a2a; }
  `;
  shadow.appendChild(style);
  const dock = document.createElement('div');
  dock.className = 'dock';
  const swatches = (['mix', ...COLOR_KEYS] as Marker[]).map((m) =>
    `<button class="swatch${m === marker ? ' on' : ''}" data-m="${m}" title="${m === 'mix' ? 'Mix all' : m}" aria-label="${m} marker" style="background:${m === 'mix' ? 'conic-gradient(#5ce1d6,#ff6996,#ffd21f,#f47a49)' : COLORS[m]}"></button>`).join('');
  dock.innerHTML = `
    <div class="row" id="row">
      <span class="brand"><span class="dot-brand"></span>Spidey</span>
      ${swatches}
      <label class="sl" title="Speed">Spd<input id="spd" type="range" min="10" max="100" value="${Math.round(speed * 100)}"></label>
      <label class="sl" title="How many words get marked">Mark<input id="dens" type="range" min="10" max="90" value="${Math.round(density * 100)}"></label>
      <button class="btn" id="pause" title="Pause (Alt+P)">Pause</button>
      <button class="btn" id="undo" title="Undo last 3 marks">Undo</button>
      <button class="btn" id="clear" title="Clear all marks">Clear</button>
      <span class="count" id="count" title="Words marked">0</span>
      ${hasExt() ? '<button class="btn" id="reader" title="Open the Spidey reader (PDF, slides, arXiv)">Reader</button>' : ''}
      <button class="btn" id="min" title="Collapse">–</button>
      <button class="btn on" id="close" title="Remove spider (Alt+X)">✕</button>
    </div>
    ${canMark ? '' : '<div class="note">This browser cannot highlight in place (needs Chrome 105+), so the spider only walks.</div>'}
    <button class="pill" id="expand"><span class="y"></span>Spidey +</button>`;
  shadow.appendChild(dock);
  document.documentElement.appendChild(host);

  const $ = <T extends HTMLElement>(id: string) => shadow.getElementById(id) as T;
  const ctx = canvas.getContext('2d')!;
  let vw = window.innerWidth, vh = window.innerHeight;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    vw = window.innerWidth; vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  const LH = 22;
  const spider = new Spider(LH, fnv1a(location.href), vw * 0.5, vh * 0.35);
  const seed = fnv1a(location.hostname + location.pathname);
  // wear whatever skin and accessory is picked in the reader
  const skin = SKINS.find((k) => k.id === saved.skin), acc = ACCESSORIES.find((a) => a.id === saved.accessory);
  if (skin) spider.skin = skin.id;
  if (acc) spider.accessory = acc.id;

  // ---------- marking ----------
  const SKIP = 'script,style,noscript,textarea,input,select,option,button,[contenteditable],svg,canvas,video';
  function wordAt(x: number, y: number): { range: Range; text: string; node: Text; start: number } | null {
    const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
    let node: Node | null = null, offset = 0;
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      if (!r) return null;
      node = r.startContainer; offset = r.startOffset;
    } else if (d.caretPositionFromPoint) {
      const p = d.caretPositionFromPoint(x, y);
      if (!p) return null;
      node = p.offsetNode; offset = p.offset;
    }
    if (!node || node.nodeType !== 3) return null;
    const parent = node.parentElement;
    if (!parent || host.contains(parent) || parent.closest(SKIP)) return null;
    const txt = node.nodeValue ?? '';
    if (offset > txt.length) return null;
    let s = Math.min(offset, txt.length), e = s;
    while (s > 0 && /\S/.test(txt[s - 1])) s--;
    while (e < txt.length && /\S/.test(txt[e])) e++;
    if (e - s < 2 || e - s > 40) return null;
    const range = document.createRange();
    range.setStart(node, s); range.setEnd(node, e);
    const rect = range.getClientRects()[0];
    // the caret can snap to a neighbouring line: only accept words actually near the sample point
    if (!rect || x < rect.left - LH || x > rect.right + LH || y < rect.top - LH * 0.7 || y > rect.bottom + LH * 0.7) return null;
    return { range, text: txt.slice(s, e), node: node as Text, start: s };
  }
  function pickColor(h: number): Color {
    return marker === 'mix' ? COLOR_KEYS[Math.floor(rand01(seed, h, 7) * COLOR_KEYS.length)] : marker;
  }
  const rx = 4.025 * LH, ry = 2.3 * LH;
  const SAMPLES: [number, number][] = [[0, 0], [-0.6, 0], [0.6, 0], [0, -0.55], [0, 0.55], [-0.35, -0.4], [0.35, -0.4], [-0.35, 0.4], [0.35, 0.4], [-0.9, 0], [0.9, 0]];
  function scan() {
    if (!canMark) return;
    for (const [fx, fy] of SAMPLES) {
      const w = wordAt(spider.x + fx * rx, spider.y + fy * ry);
      if (!w) continue;
      let set = decided.get(w.node);
      if (!set) { set = new Set(); decided.set(w.node, set); }
      if (set.has(w.start)) continue;
      set.add(w.start); // each word is decided once
      if (!isMeaningful(w.text, false)) continue;
      const h = fnv1a(w.text) ^ w.start;
      if (rand01(seed, h, 1) >= density) continue;
      const color = pickColor(h);
      highlights.get(color)!.add(w.range);
      marks.push({ color, range: w.range });
    }
    updateCount();
  }
  function undo(n: number) {
    for (let i = 0; i < n && marks.length; i++) { const m = marks.pop()!; highlights.get(m.color)!.delete(m.range); }
    updateCount();
  }
  function clearAll() {
    for (const h of highlights.values()) h.clear();
    marks.length = 0;
    updateCount();
  }
  function updateCount() { $('count').textContent = String(marks.length); }

  // ---------- controls ----------
  const pauseBtn = $<HTMLButtonElement>('pause');
  const setPaused = (v: boolean) => { paused = v; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; };
  shadow.querySelectorAll<HTMLButtonElement>('.swatch').forEach((b) => b.addEventListener('click', () => {
    marker = b.dataset.m as Marker;
    shadow.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $<HTMLInputElement>('spd').addEventListener('input', (e) => { speed = Number((e.target as HTMLInputElement).value) / 100; });
  $<HTMLInputElement>('dens').addEventListener('input', (e) => { density = Number((e.target as HTMLInputElement).value) / 100; });
  pauseBtn.addEventListener('click', () => setPaused(!paused));
  $('undo').addEventListener('click', () => undo(3));
  $('clear').addEventListener('click', clearAll);
  $('min').addEventListener('click', () => dock.classList.add('min'));
  $('expand').addEventListener('click', () => dock.classList.remove('min'));
  $('close').addEventListener('click', () => destroy());
  shadow.getElementById('reader')?.addEventListener('click', () => { void chrome.runtime.sendMessage({ type: 'spidey:open-reader' }); });
  // Escape only closes the spider while the dock itself has focus, so it never fights the page's own Escape handling
  dock.addEventListener('keydown', (e) => { if (e.key === 'Escape') destroy(); });

  // Page-level hotkeys use Alt chords, so Space, Escape and typing keep working normally on the site.
  const onKey = (e: KeyboardEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyP') { e.preventDefault(); setPaused(!paused); }
    else if (e.code === 'KeyX') { e.preventDefault(); destroy(); }
  };
  const onMove = (e: MouseEvent) => { mouse = { x: e.clientX, y: e.clientY }; };
  const onLeave = () => { mouse = null; };
  const onWheel = () => { lastWheel = performance.now(); };
  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('wheel', onWheel, { passive: true });
  document.documentElement.addEventListener('mouseleave', onLeave);
  window.addEventListener('keydown', onKey, true);

  let drag: { x: number; y: number } | null = null;
  const row = $('row');
  row.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button,input')) return;
    const r = dock.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top };
    row.setPointerCapture(e.pointerId);
  });
  row.addEventListener('pointermove', (e) => {
    if (!drag) return;
    dock.style.left = clamp(e.clientX - drag.x, 8, vw - dock.offsetWidth - 8) + 'px';
    dock.style.top = clamp(e.clientY - drag.y, 8, vh - dock.offsetHeight - 8) + 'px';
    dock.style.right = 'auto'; dock.style.bottom = 'auto';
  });
  row.addEventListener('pointerup', () => { drag = null; });

  // ---------- loop ----------
  let raf = 0, last = performance.now(), lastScan = 0, dead = false;
  function frame(now: number) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) {
      spider.update(dt, mouse, speed);
      if (spider.speed > 18 && now - lastScan > 90) { lastScan = now; scan(); }
      // edge scrolling, like the reader: near the top or bottom while heading that way
      if (performance.now() - lastWheel > 450) {
        const zone = 0.15 * vh;
        const up = spider.vy < -5 || (mouse !== null && mouse.y < spider.y - 3);
        const down = spider.vy > 5 || (mouse !== null && mouse.y > spider.y + 3);
        let rate = 0;
        if (spider.y < zone && up) rate = -600 * Math.pow(clamp((zone - spider.y) / zone, 0, 1), 1.5);
        else if (spider.y > vh - zone && down) rate = 600 * Math.pow(clamp((spider.y - (vh - zone)) / zone, 0, 1), 1.5);
        if (rate) window.scrollBy(0, rate * dt);
      }
    }
    ctx.clearRect(0, 0, vw, vh);
    spider.draw(ctx, 0, 0, 0);
  }
  raf = requestAnimationFrame(frame);
  window.dispatchEvent(new CustomEvent('spidey:overlay', { detail: { active: true } }));

  function destroy() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('wheel', onWheel);
    document.documentElement.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('keydown', onKey, true);
    if (canMark) { for (const c of COLOR_KEYS) registry!.delete(`spidey-${c}`); styleEl?.remove(); }
    marks.length = 0;
    host.remove();
    window.dispatchEvent(new CustomEvent('spidey:overlay', { detail: { active: false } }));
  }
  host.__spideyDestroy = destroy;
}
