import { MarkEngine, type MarkStats } from '../marks/MarkEngine';
import { fnv1a } from '../marks/rand';
import { Spider } from '../spider/Spider';
import { getSettings } from '../settings';
import { AutoCrawl } from './AutoCrawl';
import { Flies, type Fly } from '../fun/flies';
import { Fx, FxLayer, type BurstKind } from '../fun/fx';
import { Swarm } from '../fun/swarm';
import { sfx } from '../fun/audio';
import { award, count, getProgress, levelOf, onProgressEvent, touchDay } from '../fun/progress';
import { ACCESSORIES, isUnlocked, skinById } from '../fun/skins';

export interface StageState { paused: boolean; auto: boolean }
export interface StageOpts {
  viewport: HTMLElement; scroller: HTMLElement; page: HTMLElement; canvas: HTMLCanvasElement;
  paperId: string; title: string; onState: (s: StageState) => void;
  onStats?: (s: MarkStats) => void;
  /** Fixed spider scale for fixed-layout documents (PDF, slides). Flowing documents read it from CSS. */
  lineHeight?: number;
  /** false for fixed-layout documents: the model-name mark must not reflow anything. */
  reflow?: boolean;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Stage {
  private spider!: Spider; private engine!: MarkEngine; private auto: AutoCrawl;
  private ctx: CanvasRenderingContext2D;
  private raf = 0; private last = 0; private sim = 0; private destroyed = false; private ready = false;
  private paused = false; private autoOn = false; private timescale = 1;
  // layout cache (measured only on resize, never per frame)
  private vpLeft = 0; private vpTop = 0; private vw = 0; private vh = 0; private dpr = 1;
  private pageLeft = 0; private pageTop = 0; private pageW = 0; private lh = 29; private maxScroll = 0;
  private scrollTop = 0; private scrollF = 0; private camVel = 0; private lastWheel = -1e9;
  // input
  private mx = 0; private my = 0; private mouseKnown = false; private mouseOver = false;
  private autoAnchor = { x: 0, y: 0 };
  private zipTarget: { x: number; y: number; until: number } | null = null;
  private webPing: { x: number; y: number; until: number } | null = null;
  private lastStatsAt = 0;
  // playground
  private flies: Flies; private fx = new Fx(); private swarm = new Swarm(); private layer: FxLayer | null = null;
  private trail: { x: number; y: number; t: number }[] = [];
  private lastMouseMove = 0; private combo = 0; private lastMarkAt = -1e9; private tierHit = 0; private lanternOn = false;
  private sfxKey = '';
  // fps
  private fpsEl: HTMLElement | null = null; private fpsAcc = 0; private fpsN = 0; private fpsMax = 0;
  private ro: ResizeObserver;
  private cleanups: (() => void)[] = [];

  constructor(private o: StageOpts) {
    this.ctx = o.canvas.getContext('2d')!;
    this.auto = new AutoCrawl(fnv1a(o.paperId));
    this.flies = new Flies(fnv1a(o.paperId));
    const ts = Number(new URLSearchParams(location.search).get('timescale'));
    if (ts > 0 && isFinite(ts)) this.timescale = ts;
    this.ro = new ResizeObserver(() => this.measureLayout());
    void this.init();
  }

  private async init() {
    try { await document.fonts.ready; } catch { /* ignore */ }
    if (this.destroyed) return;
    const { viewport, scroller, page } = this.o;
    this.measureLayout(true);
    this.engine = new MarkEngine(page, this.o.paperId, this.o.title, { reflow: this.o.reflow ?? true });
    this.spider = new Spider(this.lh, fnv1a(this.o.paperId), this.pageW / 2, this.scrollTop + 0.38 * this.vh - this.pageTop);
    this.auto.measure(page, this.lh);
    this.layer = new FxLayer(viewport);
    const sp0 = this.spider;
    sp0.onStep = (k) => sfx.step(k);
    sp0.onWake = () => sfx.startle();
    sp0.onSleep = () => count('naps');
    this.engine.onMark = (cls, src) => this.handleMark(cls, src);
    const off = onProgressEvent((e) => {
      const at = this.screenPos();
      if (e.type === 'level') { this.layer?.burst(`LEVEL ${e.level}!`, at.x, at.y - 70, 'big'); this.fx.confetti(at.x, at.y, 36, 1.1); sfx.levelUp(); }
      else if (e.type === 'badge') { this.fx.stars(at.x, at.y - 30, 10); sfx.badge(); }
    });
    this.cleanups.push(off);
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true }); window.addEventListener('keydown', unlock);
    this.cleanups.push(() => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); });
    touchDay();
    if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __spidey?: unknown }).__spidey = { stage: this, spider: this.spider, sfx, progress: { award, count } };
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, t: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(t, f as EventListener, { passive: true }); this.cleanups.push(() => el.removeEventListener(t, f as EventListener));
    };
    on(viewport, 'mousemove', (e) => {
      this.mx = e.clientX; this.my = e.clientY; this.mouseKnown = true; this.mouseOver = true; this.lastMouseMove = performance.now();
      if (this.autoOn && Math.hypot(e.clientX - this.autoAnchor.x, e.clientY - this.autoAnchor.y) > 2) this.setAuto(false);
    });
    on(viewport, 'mouseenter', () => { this.mouseOver = true; });
    on(viewport, 'mouseleave', () => { this.mouseOver = false; });
    on(scroller, 'wheel', () => { this.lastWheel = performance.now(); });
    on(scroller, 'scroll', () => { this.scrollTop = this.scrollF = scroller.scrollTop; });
    const onWin = () => this.measureLayout();
    window.addEventListener('resize', onWin); this.cleanups.push(() => window.removeEventListener('resize', onWin));
    this.ro.observe(viewport); this.ro.observe(page);
    this.ready = true;
    this.emitStats(true);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ----- layout (measured only on resize / reflow) -----
  private measureLayout(first = false) {
    const { viewport, scroller, page, canvas } = this.o;
    const vr = viewport.getBoundingClientRect();
    this.vpLeft = vr.left; this.vpTop = vr.top; this.vw = vr.width; this.vh = vr.height;
    this.dpr = window.devicePixelRatio || 1;
    const w = Math.round(this.vw * this.dpr), h = Math.round(this.vh * this.dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    this.scrollTop = this.scrollF = scroller.scrollTop;
    this.maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const pr = page.getBoundingClientRect();
    this.pageLeft = pr.left - vr.left; this.pageTop = pr.top - vr.top + this.scrollTop;
    const lh = this.o.lineHeight ?? parseFloat(getComputedStyle(page).lineHeight);
    const newLh = isFinite(lh) ? lh : 29;
    const widthChanged = Math.abs(page.offsetWidth - this.pageW) > 0.5;
    this.pageW = page.offsetWidth;
    if (!first && this.ready) {
      if (newLh !== this.lh) this.spider.setLh(newLh);
      if (widthChanged) this.engine.measure();
      this.auto.measure(page, newLh);
    }
    this.lh = newLh;
  }

  // ----- public controls -----
  togglePause() { this.paused = !this.paused; this.emit(); }
  toggleAuto() { this.setAuto(!this.autoOn); }
  private setAuto(v: boolean) {
    if (v === this.autoOn || !this.ready) return;
    this.autoOn = v;
    if (v) { this.autoAnchor = { x: this.mx, y: this.my }; this.auto.begin(this.spider.x, this.spider.y); this.paused = false; }
    this.camVel = 0;
    this.emit();
  }
  /** New words were added to the DOM (lazy pages): index them and re-plan the auto crawl. */
  refresh() {
    if (!this.ready || this.destroyed) return;
    this.engine.rebuild();
    this.auto.measure(this.o.page, this.lh);
    this.emitStats(true);
  }
  clearMarks() {
    if (!this.ready) return;
    const had = this.engine.getStats().marked > 0;
    this.engine.clear(this.spider.x, this.spider.y);
    this.emitStats(true);
    if (had) { // OBLITERATE: boom, shake, a fountain of tiny spiders
      const at = this.screenPos();
      sfx.boom(); this.layer?.shake(); this.fx.confetti(this.vw / 2, this.vh * 0.55, 46, 1.25);
      this.layer?.burst('OBLITERATED!', this.vw / 2, this.vh * 0.4, 'big');
      count('obliterates'); award(1);
      void at;
    }
    this.combo = 0;
  }
  undoMarks(n = 3) { if (this.ready) { this.engine.undo(n); this.emitStats(true); sfx.undo(); } }
  paintWord(el: HTMLElement) { if (this.ready) { this.engine.paintElement(el, this.sim); this.emitStats(true); } }
  thwipTo(clientX: number, clientY: number) {
    if (!this.ready) return;
    const x = clamp(clientX, this.vpLeft + 6, this.vpLeft + this.vw - 6) - this.vpLeft - this.pageLeft;
    const y = clamp(clientY, this.vpTop + 6, this.vpTop + this.vh - 6) - this.vpTop + this.scrollTop - this.pageTop;
    if (this.autoOn) this.setAuto(false);
    this.paused = false;
    sfx.thwip(); count('thwips'); award(0.5);
    this.zipTarget = { x, y, until: this.sim + 850 };
    this.webPing = { x, y, until: this.sim + 360 };
    this.emit();
  }
  // ----- playground -----
  /** the spider's position in viewport coordinates */
  private screenPos() { return { x: this.pageLeft + this.spider.x, y: this.pageTop - this.scrollTop + this.spider.y }; }
  private burst(text: string, kind: BurstKind = 'pow') { const a = this.screenPos(); this.layer?.burst(text, a.x, a.y - 60, kind); }

  private handleMark(cls: string, source: 'spider' | 'paint') {
    this.combo = this.sim - this.lastMarkAt < 1400 ? this.combo + 1 : 1;
    if (this.combo === 1) this.tierHit = 0;
    this.lastMarkAt = this.sim;
    sfx.mark(this.combo);
    count('marks');
    const special = cls.startsWith('km-') ? 2.2 : cls === 'm-model' ? 8 : 0.2;
    award(special);
    if (cls === 'm-model') { this.burst('MODEL FOUND!', 'good'); const a = this.screenPos(); this.fx.stars(a.x, a.y, 12); }
    this.layer?.combo(this.combo);
    const tiers: [number, string][] = [[8, 'NICE!'], [15, 'COMBO!'], [25, 'UNSTOPPABLE!'], [40, 'ARACHNO-MANIA!']];
    tiers.forEach(([n, label], i) => {
      if (this.combo === n && this.tierHit < i + 1) {
        this.tierHit = i + 1; sfx.combo(i); award(3 * (i + 1));
        this.burst(label, i >= 2 ? 'big' : 'good');
        if (i >= 1) { const a = this.screenPos(); this.fx.confetti(a.x, a.y, 14 + i * 8, 0.8); }
      }
    });
    void source;
  }
  private onCatch(f: Fly) {
    sfx.chomp(); count('flies'); award(15);
    const a = this.screenPos(); this.layer?.burst('SNACK!', a.x, a.y - 60, 'good');
    this.fx.stars(this.pageLeft + f.x, this.pageTop - this.scrollTop + f.y, 8);
  }
  /** a spin and a hop */
  trick() {
    if (!this.ready) return;
    this.spider.trick(); sfx.whee(); count('tricks'); award(2);
    const a = this.screenPos();
    this.fx.confetti(a.x, a.y, 16, 0.7);
    this.layer?.burst(['WHEEE!', 'TA-DA!', 'FLIP!', 'SPIN!'][Math.floor(Math.random() * 4)], a.x, a.y - 70, 'pow');
  }
  /** wrap a block of text in silk (or free it again) */
  cocoon(el: HTMLElement, clientX: number, clientY: number) {
    if (!this.ready) return;
    const wrapped = el.classList.toggle('cocooned');
    this.thwipTo(clientX, clientY);
    if (wrapped) { count('cocoons'); award(3); }
    this.layer?.burst(wrapped ? 'WRAPPED!' : 'FREED!', clientX - this.vpLeft, clientY - this.vpTop - 40, 'pow');
  }
  /** the Konami code */
  startSwarm() {
    if (!this.ready) return;
    this.swarm.start(this.vw, this.vh); sfx.swarm(); count('konami'); award(25);
    this.layer?.burst('SWARM!!', this.vw / 2, this.vh * 0.3, 'big');
  }

  private drawLantern(c: CanvasRenderingContext2D, sp: Spider) {
    const sx = this.pageLeft + sp.x, sy = this.pageTop - this.scrollTop + sp.y, k = this.lh / 29;
    const dark = c.createRadialGradient(sx, sy, 70 * k, sx, sy, 320 * k);
    dark.addColorStop(0, 'rgba(10, 8, 26, 0)'); dark.addColorStop(1, 'rgba(10, 8, 26, 0.74)');
    c.fillStyle = dark; c.fillRect(0, 0, this.vw, this.vh);
    const warm = c.createRadialGradient(sx, sy, 0, sx, sy, 210 * k);
    warm.addColorStop(0, 'rgba(255, 214, 140, 0.18)'); warm.addColorStop(1, 'rgba(255, 214, 140, 0)');
    c.fillStyle = warm; c.fillRect(0, 0, this.vw, this.vh);
  }
  private drawTrail(c: CanvasRenderingContext2D, ox: number, oy: number, bright: boolean) {
    const tr = this.trail;
    if (tr.length < 2) return;
    c.save(); c.translate(ox, oy); c.lineWidth = 1; c.lineCap = 'round';
    for (let i = 1; i < tr.length; i++) {
      const age = (this.sim - tr[i].t) / 3200;
      if (age >= 1) continue;
      c.strokeStyle = bright ? `rgba(255,240,210,${(1 - age) * 0.55})` : `rgba(120,125,140,${(1 - age) * 0.45})`;
      c.beginPath(); c.moveTo(tr[i - 1].x, tr[i - 1].y); c.lineTo(tr[i].x, tr[i].y); c.stroke();
    }
    c.restore();
  }

  private emitStats(force = false) {
    if (!this.o.onStats || !this.ready) return;
    if (!force && (!this.engine.dirtyStats || performance.now() - this.lastStatsAt < 180)) return;
    this.lastStatsAt = performance.now();
    this.o.onStats(this.engine.getStats());
  }
  setFpsEl(el: HTMLElement | null) { this.fpsEl = el; this.fpsAcc = 0; this.fpsN = 0; this.fpsMax = 0; }
  private emit() { this.o.onState({ paused: this.paused, auto: this.autoOn }); }

  destroy() {
    this.destroyed = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.layer?.destroy();
    this.cleanups.forEach((f) => f());
  }

  private setScroll(v: number) {
    const q = Math.round(clamp(v, 0, this.maxScroll) * this.dpr) / this.dpr;
    this.scrollF = clamp(v, 0, this.maxScroll);
    if (q !== this.scrollTop) { this.scrollTop = q; this.o.scroller.scrollTop = q; }
  }

  // ----- frame: input -> spider -> marks -> scrolling -> draw -----
  private frame = (ts: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (ts - this.last) / 1000 : 1 / 60;
    this.last = ts;
    this.trackFps(raw);
    const dt = Math.min(raw, 0.05) * this.timescale;
    this.sim += dt * 1000;
    const st = getSettings();
    const sp = this.spider;

    // input
    let target: { x: number; y: number } | null = null;
    if (!this.paused) {
      if (this.zipTarget && this.sim < this.zipTarget.until) {
        target = { x: this.zipTarget.x, y: this.zipTarget.y };
      } else if (this.autoOn) {
        target = this.auto.update(dt, st.speed, this.lh);
      } else {
        // when the mouse sits still and bugs are on, the spider goes hunting on its own
        const idle = performance.now() - this.lastMouseMove > 1200;
        const prey = st.bugs && idle ? this.flies.nearest(sp.x, sp.y) : null;
        if (prey) {
          target = { x: prey.x + Math.cos(prey.a) * prey.speed * 0.25, y: prey.y + Math.sin(prey.a) * prey.speed * 0.25 };
        } else if (this.mouseKnown && this.mouseOver) {
          const cx = clamp(this.mx, this.vpLeft + 6, this.vpLeft + this.vw - 6);
          const cy = clamp(this.my, this.vpTop + 6, this.vpTop + this.vh - 6);
          target = { x: cx - this.vpLeft - this.pageLeft, y: cy - this.vpTop + this.scrollTop - this.pageTop };
        }
      }
    }
    const key = `${st.sound}:${st.volume}`;
    if (key !== this.sfxKey) { this.sfxKey = key; sfx.configure(st.sound, st.volume); }
    const lvl = levelOf(getProgress().xp), skin = skinById(st.skin), acc = ACCESSORIES.find((a) => a.id === st.accessory);
    sp.skin = isUnlocked(lvl, skin) ? skin.id : 'classic';
    sp.accessory = acc && isUnlocked(lvl, acc) ? acc.id : 'none';
    if (st.lantern && !this.lanternOn) count('lantern');
    this.lanternOn = st.lantern;
    sp.update(dt, target, st.speed);

    // flies, and the silk trail
    const top = this.scrollTop - this.pageTop;
    this.flies.update(dt, { x0: 0, y0: top, x1: this.pageW, y1: top + this.vh }, { x: sp.x, y: sp.y, mouth: sp.mouth(), size: sp.size }, st.bugs, (f) => this.onCatch(f));
    const lastT = this.trail[this.trail.length - 1];
    if (!lastT || Math.hypot(sp.x - lastT.x, sp.y - lastT.y) > 9) this.trail.push({ x: sp.x, y: sp.y, t: this.sim });
    while (this.trail.length > 0 && (this.sim - this.trail[0].t > 3200 || this.trail.length > 260)) this.trail.shift();

    // marks
    this.engine.density = st.density;
    this.engine.markerMode = st.marker;
    this.engine.update(sp.x, sp.y, this.lh, this.sim, sp.speed);
    this.emitStats();

    // scrolling
    const sy = sp.y + this.pageTop - this.scrollTop;
    if (this.autoOn) {
      const err = sy / this.vh - 0.45, dead = 0.1;
      let want = 0;
      if (Math.abs(err) > dead) want = clamp(Math.sign(err) * (Math.abs(err) - dead) * this.vh * 3, -420, 420);
      this.camVel += (want - this.camVel) * (1 - Math.exp(-dt / 0.25));
      if (Math.abs(this.camVel) > 0.05) this.setScroll(this.scrollF + this.camVel * dt);
    } else if (performance.now() - this.lastWheel > 450) {
      const zone = 0.15 * this.vh;
      const up = sp.vy < -5 || (target !== null && target.y < sp.y - 3);
      const down = sp.vy > 5 || (target !== null && target.y > sp.y + 3);
      let rate = 0;
      if (sy < zone && up) rate = -600 * Math.pow(clamp((zone - sy) / zone, 0, 1), 1.5);
      else if (sy > this.vh - zone && down) rate = 600 * Math.pow(clamp((sy - (this.vh - zone)) / zone, 0, 1), 1.5);
      if (rate) this.setScroll(this.scrollF + rate * dt);
    }

    // draw
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.vw, this.vh);
    if (st.lantern) this.drawLantern(c, sp);
    if (this.webPing && this.sim < this.webPing.until) {
      const alpha = (this.webPing.until - this.sim) / 360;
      const oy = this.pageTop - this.scrollTop;
      c.save();
      c.strokeStyle = `rgba(194, 31, 29, ${alpha * 0.85})`;
      c.lineWidth = 2;
      c.setLineDash([6, 4]);
      c.beginPath();
      c.moveTo(this.pageLeft + sp.x, oy + sp.y);
      c.lineTo(this.pageLeft + this.webPing.x, oy + this.webPing.y);
      c.stroke();
      c.restore();
    }
    const ox = this.pageLeft, oy = this.pageTop - this.scrollTop;
    if (st.trail) this.drawTrail(c, ox, oy, st.lantern);
    this.flies.draw(c, ox, oy, this.lh / 29);
    sp.draw(c, ox, oy, this.scrollTop - this.pageTop);
    this.fx.update(dt); this.fx.draw(c);
    this.swarm.update(dt, this.vw, this.vh); this.swarm.draw(c);
  };

  private trackFps(raw: number) {
    if (!this.fpsEl) return;
    this.fpsAcc += raw; this.fpsN++; this.fpsMax = Math.max(this.fpsMax, raw);
    if (this.fpsAcc >= 0.5) {
      this.fpsEl.textContent = `${Math.round(this.fpsN / this.fpsAcc)} fps · ${((this.fpsAcc / this.fpsN) * 1000).toFixed(1)} ms (max ${(this.fpsMax * 1000).toFixed(0)})`;
      this.fpsAcc = 0; this.fpsN = 0; this.fpsMax = 0;
    }
  }
}
