import { mulberry32, rand01 } from '../marks/rand';

interface Band { x0: number; x1: number; y: number; block: number; y0: number; y1: number }
interface Wp { x: number; y: number; sp: number; pause?: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Reading-order sweep of the paper in bands; produces a smooth walker position for the spider to follow. */
export class AutoCrawl {
  private bands: Band[] = [];
  private wps: Wp[] = [];
  private bandIdx = 0;
  private skipFirst = false;
  private pauseT = 0;
  private wx = 0; private wy = 0; private hd = 0; private t = 0;
  done = false;
  private curBlock = 0; private curRel = 0;
  private rnd = mulberry32(12345);

  constructor(private seed: number) {}

  /** Rebuild bands from the DOM. Keeps its place in the paper if already running. */
  measure(page: HTMLElement, lh: number) {
    const pr = page.getBoundingClientRect();
    const bands: Band[] = [];
    page.querySelectorAll<HTMLElement>('[data-b]').forEach((el, bi) => {
      const isEq = el.dataset.k === 'eq';
      const r = (isEq ? el.querySelector('math') ?? el : el).getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      const x0 = r.left - pr.left, x1 = r.right - pr.left, y0 = r.top - pr.top, y1 = r.bottom - pr.top;
      const S = 2.8 * lh, h = y1 - y0;
      const ys: number[] = [];
      if (h <= 2 * lh) ys.push((y0 + y1) / 2);
      else {
        for (let c = y0 + 0.9 * lh; c <= y1 - 0.9 * lh + 0.4 * S; c += S) ys.push(c);
        if (ys[ys.length - 1] + 2.3 * lh < y1) ys.push(y1 - 0.9 * lh);
      }
      ys.forEach((y, k) => bands.push({ x0, x1, y: y + (rand01(this.seed, bi * 64 + k, 9) - 0.5) * 0.5 * lh, block: bi, y0, y1 }));
    });
    const wasRunning = this.bands.length > 0 && !this.done;
    const prevBlock = this.curBlock, prevRel = this.curRel;
    this.bands = bands;
    if (wasRunning) {
      let best = 0, bd = Infinity;
      bands.forEach((b, i) => {
        const d = Math.abs(b.block - prevBlock) * 1e4 + Math.abs((b.y - b.y0) / Math.max(1, b.y1 - b.y0) - prevRel);
        if (d < bd) { bd = d; best = i; }
      });
      this.bandIdx = best; this.wps = []; this.skipFirst = false;
    }
  }

  begin(x: number, y: number) {
    this.wx = x; this.wy = y; this.hd = -Math.PI / 2; this.done = false; this.wps = []; this.skipFirst = false; this.pauseT = 0;
    let best = 0, bd = Infinity;
    this.bands.forEach((b, i) => {
      const d = Math.abs(b.y - y) + (x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0);
      if (d < bd) { bd = d; best = i; }
    });
    this.bandIdx = best;
    if (!this.bands.length) this.done = true;
  }

  private ends(b: Band, i: number): [number, number] {
    const w = b.x1 - b.x0;
    return [b.x0 + w * (0.01 + 0.06 * rand01(this.seed, i, 21)), b.x1 - w * (0.01 + 0.06 * rand01(this.seed, i, 22))];
  }

  private plan(lh: number) {
    if (this.bandIdx >= this.bands.length) { this.done = true; return; }
    const b = this.bands[this.bandIdx];
    const [sx, ex] = this.ends(b, this.bandIdx);
    const pts: Wp[] = [{ x: sx, y: b.y, sp: 1 }];
    let off = 0;
    for (let x = sx + 120 + this.rnd() * 80; x < ex - 60; x += 120 + this.rnd() * 80) {
      off = clamp(off + (this.rnd() - 0.5) * 1.2 * lh, -0.9 * lh, 0.9 * lh);
      pts.push({ x, y: b.y + off, sp: 1 });
    }
    pts.push({ x: ex, y: b.y, sp: 1 });
    if (this.skipFirst) pts.shift();
    const nb = this.bands[this.bandIdx + 1];
    if (nb) {
      if (this.rnd() < 0.15) pts[pts.length - 1].pause = 0.15 + this.rnd() * 0.3;
      const [nsx] = this.ends(nb, this.bandIdx + 1);
      const mx = (ex + nsx) / 2 + (this.rnd() - 0.5) * 120, my = (b.y + nb.y) / 2 + (this.rnd() - 0.3) * lh;
      pts.push({ x: mx, y: my, sp: 1.3 }, { x: nsx, y: nb.y, sp: 1.3 });
      this.skipFirst = true;
    }
    this.wps = pts;
    this.bandIdx++;
    this.curBlock = b.block;
    this.curRel = (b.y - b.y0) / Math.max(1, b.y1 - b.y0);
  }

  /** Advance the walker; returns the position the spider should follow. */
  update(dt: number, speed: number, lh: number): { x: number; y: number } {
    this.t += dt;
    if (this.pauseT > 0) { this.pauseT -= dt; return { x: this.wx, y: this.wy }; }
    if (!this.wps.length && !this.done) this.plan(lh);
    const wp = this.wps[0];
    if (!wp) return { x: this.wx, y: this.wy };
    const dx = wp.x - this.wx, dy = wp.y - this.wy, dist = Math.hypot(dx, dy);
    const diff = angDiff(Math.atan2(dy, dx), this.hd);
    const maxTurn = 4 * (1 + 140 / Math.max(dist, 20)) * dt;
    this.hd += clamp(diff, -maxTurn, maxTurn) + 0.3 * Math.sin(this.t * 1.9) * dt;
    const pace = (240 + 280 * speed) * wp.sp * (1 - 0.45 * Math.min(1, Math.abs(diff) / (Math.PI / 2))) *
      (dist < 80 ? 0.55 + 0.45 * (dist / 80) : 1) * (1 + 0.1 * Math.sin(this.t * 0.8));
    this.wx += Math.cos(this.hd) * pace * dt; this.wy += Math.sin(this.hd) * pace * dt;
    if (dist < 26) { this.wps.shift(); if (wp.pause) this.pauseT = wp.pause; }
    return { x: this.wx, y: this.wy };
  }
}
