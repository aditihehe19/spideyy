import { mulberry32 } from '../marks/rand';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const DEG = Math.PI / 180;

// hip (forward, side) in L; rest foot (forward, side) in R; knee pole in degrees from forward
const DEFS = [
  { hf: 0.12, hs: 0.13, rf: 0.6, rs: 0.72, pole: 18 },
  { hf: 0.05, hs: 0.17, rf: 0.2, rs: 0.98, pole: 58 },
  { hf: -0.03, hs: 0.17, rf: -0.2, rs: 0.98, pole: 124 },
  { hf: -0.1, hs: 0.13, rf: -0.56, rs: 0.76, pole: 166 },
];

interface Leg {
  def: (typeof DEFS)[number]; side: 1 | -1; idx: number; group: 0 | 1;
  hx: number; hy: number; fx: number; fy: number; kx: number; ky: number;
  stepping: boolean; t: number; dur: number; sx: number; sy: number; jx: number; jy: number; lift: number;
}

export class Spider {
  x: number; y: number; vx = 0; vy = 0; heading = -Math.PI / 2; speed = 0;
  private L = 0; private R = 0; private thigh = 0; private shin = 0;
  private sx = 0; private sy = 0; private hasSmooth = false;
  private anchorX: number;
  private legs: Leg[] = [];
  private lastGroup: 0 | 1 = 1;
  private sinceStop = 99;
  private rng: () => number;

  constructor(lh: number, seed: number, x: number, y: number) {
    this.x = x; this.y = y; this.anchorX = x;
    this.rng = mulberry32(seed || 1);
    this.setLh(lh);
    for (const side of [-1, 1] as const)
      DEFS.forEach((def, idx) => {
        this.legs.push({ def, side, idx, group: ((idx + (side > 0 ? 1 : 0)) % 2) as 0 | 1, hx: 0, hy: 0, fx: 0, fy: 0, kx: 0, ky: 0,
          stepping: false, t: 0, dur: 0.1, sx: 0, sy: 0, jx: 0, jy: 0, lift: 0 });
      });
    this.placeHips();
    for (const g of this.legs) { const r = this.rest(g); g.fx = r[0]; g.fy = r[1]; }
    this.solve();
  }

  setLh(lh: number) {
    this.L = lh * 0.85; this.R = 3.5 * this.L; this.thigh = 0.7 * this.R; this.shin = 0.66 * this.R;
  }
  reset(x: number, y: number) {
    this.x = x; this.y = y; this.vx = this.vy = 0; this.hasSmooth = false; this.anchorX = x;
    this.placeHips();
    for (const g of this.legs) { const r = this.rest(g); g.fx = r[0]; g.fy = r[1]; g.stepping = false; }
    this.solve();
  }

  // ----- body motion -----
  update(dtIn: number, target: { x: number; y: number } | null, speedSetting: number) {
    const dt = Math.max(dtIn, 1e-4);
    const s = clamp(speedSetting, 0, 1);
    if (target) {
      if (!this.hasSmooth) { this.sx = this.x; this.sy = this.y; this.hasSmooth = true; }
      const a = 1 - Math.exp(-dt / lerp(0.12, 0.035, s));
      this.sx += (target.x - this.sx) * a; this.sy += (target.y - this.sy) * a;
      const w = lerp(3.2, 11, s);
      const n = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        const ax = w * w * (this.sx - this.x) - 2 * w * this.vx;
        const ay = w * w * (this.sy - this.y) - 2 * w * this.vy;
        this.vx += ax * h; this.vy += ay * h;
        this.x += this.vx * h; this.y += this.vy * h;
      }
      const sp = Math.hypot(this.vx, this.vy), max = lerp(380, 1300, s);
      if (sp > max) { this.vx *= max / sp; this.vy *= max / sp; }
      if (Math.hypot(this.sx - this.x, this.sy - this.y) < 0.75 && sp < 6) { this.vx = this.vy = 0; }
    } else {
      this.hasSmooth = false;
      const k = Math.exp(-9 * dt);
      this.vx *= k; this.vy *= k;
      if (Math.hypot(this.vx, this.vy) < 4) this.vx = this.vy = 0;
      this.x += this.vx * dt; this.y += this.vy * dt;
    }
    this.speed = Math.hypot(this.vx, this.vy);
    if (this.speed > 25) {
      const want = Math.atan2(this.vy, this.vx);
      let d = want - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-lerp(5, 13, clamp(this.speed / 420, 0, 1)) * dt));
    }
    this.anchorX += (this.x - this.anchorX) * (1 - Math.exp(-dt / 0.3));

    if (this.speed > 8) this.sinceStop = 0; else this.sinceStop += dt;
    this.placeHips();
    this.gait(dt);
    this.solve();
  }

  // ----- geometry -----
  private placeHips() {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), L = this.L;
    for (const g of this.legs) {
      const f = g.def.hf * L, r = g.def.hs * L * g.side;
      g.hx = this.x + c * f - s * r; g.hy = this.y + s * f + c * r;
    }
  }
  private rest(g: Leg): [number, number] {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), R = this.R;
    const f = g.def.rf * R, r = g.def.rs * R * g.side;
    return [this.x + c * f - s * r, this.y + s * f + c * r];
  }
  private baseDur() {
    return lerp(0.17, 0.062, Math.pow(clamp(this.speed / 800, 0, 1), 0.7));
  }
  private target(g: Leg, dur: number, jitter: boolean): [number, number] {
    const R = this.R, reach = this.thigh + this.shin;
    const r = this.rest(g);
    let lx = this.vx * (dur * 0.6 + 0.05), ly = this.vy * (dur * 0.6 + 0.05);
    const ll = Math.hypot(lx, ly), cap = 0.45 * R;
    if (ll > cap) { lx *= cap / ll; ly *= cap / ll; }
    let tx = r[0] + lx + (jitter ? g.jx : 0), ty = r[1] + ly + (jitter ? g.jy : 0);
    const dx = tx - g.hx, dy = ty - g.hy, d = Math.hypot(dx, dy), max = 0.9 * reach;
    if (d > max) { tx = g.hx + (dx * max) / d; ty = g.hy + (dy * max) / d; }
    return [tx, ty];
  }
  private startStep(g: Leg) {
    g.stepping = true; g.t = 0; g.sx = g.fx; g.sy = g.fy;
    g.dur = this.baseDur() * (0.9 + 0.2 * this.rng());
    g.jx = (this.rng() * 2 - 1) * 0.05 * this.R; g.jy = (this.rng() * 2 - 1) * 0.05 * this.R;
  }

  private gait(dt: number) {
    const R = this.R, reach = this.thigh + this.shin;
    let any = false;
    for (const g of this.legs) {
      if (!g.stepping) continue;
      g.t += dt / g.dur;
      const tg = this.target(g, g.dur, true);
      if (g.t >= 1) { g.fx = tg[0]; g.fy = tg[1]; g.stepping = false; g.lift = 0; continue; }
      any = true;
      const e = ease(g.t), arc = Math.sin(Math.PI * g.t);
      let px = lerp(g.sx, tg[0], e), py = lerp(g.sy, tg[1], e);
      const ox = px - g.hx, oy = py - g.hy, ol = Math.hypot(ox, oy) || 1;
      px += (ox / ol) * arc * 0.09 * R; py += (oy / ol) * arc * 0.09 * R - arc * 0.05 * R;
      g.fx = px; g.fy = py; g.lift = arc;
    }
    if (!any) {
      const moving = this.speed > 8;
      const thr = (moving ? 0.3 : this.sinceStop < 0.9 ? 0.1 : 0.3) * R;
      const bd = this.baseDur();
      const need = [0, 0];
      for (const g of this.legs) {
        const t = this.target(g, bd, false);
        need[g.group] = Math.max(need[g.group], Math.hypot(t[0] - g.fx, t[1] - g.fy) / thr);
      }
      const other = (1 - this.lastGroup) as 0 | 1;
      let start = -1;
      if (need[other] >= 1) start = other; else if (need[this.lastGroup] >= 1.15) start = this.lastGroup;
      if (start >= 0) {
        for (const g of this.legs) {
          if (g.group !== start) continue;
          const t = this.target(g, bd, false);
          if (Math.hypot(t[0] - g.fx, t[1] - g.fy) < 0.3 * thr) continue;
          this.startStep(g);
        }
        this.lastGroup = start as 0 | 1;
      }
    }
    for (const g of this.legs) // emergency steps
      if (!g.stepping && Math.hypot(g.fx - g.hx, g.fy - g.hy) > 0.985 * reach) this.startStep(g);
  }

  private solve() {
    const a = this.thigh, b = this.shin;
    for (const g of this.legs) {
      const dx = g.fx - g.hx, dy = g.fy - g.hy;
      const d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 1e-3, (a + b) * 0.9995);
      const base = Math.atan2(dy, dx);
      const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
      const pole = this.heading + g.side * g.def.pole * DEG;
      const px = Math.cos(pole), py = Math.sin(pole);
      const k1x = Math.cos(base + A) * a, k1y = Math.sin(base + A) * a;
      const k2x = Math.cos(base - A) * a, k2y = Math.sin(base - A) * a;
      const pick1 = k1x * px + k1y * py >= k2x * px + k2y * py;
      g.kx = g.hx + (pick1 ? k1x : k2x); g.ky = g.hy + (pick1 ? k1y : k2y);
    }
  }

  // ----- drawing: ctx already scaled by dpr; (ox, oy) maps page coords to canvas CSS px; topY is the viewport top in page coords -----
  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, topY: number) {
    const L = this.L, c = Math.cos(this.heading), s = Math.sin(this.heading);
    const at = (f: number, sd: number): [number, number] => [this.x + c * f * L - s * sd * L, this.y + s * f * L + c * sd * L];
    ctx.save();
    ctx.translate(ox, oy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const ab = at(-0.86, 0);

    // 1. silk thread
    ctx.strokeStyle = 'rgba(24, 22, 20, 0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(this.anchorX, topY);
    ctx.quadraticCurveTo(this.anchorX, topY + (ab[1] - topY) * 0.6, ab[0], ab[1]); ctx.stroke();

    // 2. web lines
    ctx.strokeStyle = 'rgba(32, 178, 170, 0.36)';
    ctx.beginPath();
    for (const g of this.legs) { ctx.moveTo(this.x, this.y); ctx.lineTo(g.kx, g.ky); }
    for (let i = 0; i < 8; i += 4) for (let k = 0; k < 3; k++) {
      const p = this.legs[i + k], q = this.legs[i + k + 1];
      ctx.moveTo(p.kx, p.ky); ctx.lineTo(q.kx, q.ky);
    }
    ctx.stroke();

    // 3. legs
    ctx.strokeStyle = '#5b5b5b'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const g of this.legs) { ctx.moveTo(g.hx, g.hy); ctx.lineTo(g.kx, g.ky); ctx.lineTo(g.fx, g.fy); }
    ctx.stroke();

    // 4. joint dots
    ctx.fillStyle = '#606060';
    ctx.beginPath();
    for (const g of this.legs) {
      ctx.moveTo(g.kx + 2, g.ky); ctx.arc(g.kx, g.ky, 2, 0, Math.PI * 2);
      const r = 2 + 0.6 * g.lift;
      ctx.moveTo(g.fx + r, g.fy); ctx.arc(g.fx, g.fy, r, 0, Math.PI * 2);
    }
    ctx.fill();

    // 5. pedipalps
    ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = 1.6;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      const p0 = at(0.4, 0.08 * sd), p1 = at(0.56, 0.15 * sd), p2 = at(0.68, 0.12 * sd);
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }

    // 6. abdomen
    const grad = ctx.createLinearGradient(0, ab[1] - 0.95 * L, 0, ab[1] + 0.95 * L);
    grad.addColorStop(0, '#2a2a2c'); grad.addColorStop(0.5, '#0e0e0f'); grad.addColorStop(1, '#050505');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.fill();

    // 7. head
    const hd = at(0.16, 0);
    ctx.fillStyle = '#141415';
    ctx.beginPath(); ctx.ellipse(hd[0], hd[1], 0.3 * L, 0.26 * L, this.heading, 0, Math.PI * 2); ctx.fill();

    // 8. glossy highlight, fixed toward the screen's top-left (does not rotate)
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.clip();
    const hx = ab[0] - 0.35 * L, hy = ab[1] - 0.2 * L;
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.75 * L);
    hg.addColorStop(0, 'rgba(255,255,255,0.42)'); hg.addColorStop(0.35, 'rgba(255,255,255,0.12)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; ctx.fillRect(ab[0] - L * 1.2, ab[1] - L * 1.2, L * 2.4, L * 2.4);
    ctx.restore();
    ctx.restore();
  }
}
