import { mulberry32 } from '../marks/rand';
import { skinById, type AccessoryId, type SkinId } from '../fun/skins';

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

export type Pose = 'awake' | 'groom' | 'sleep';
const GROOM_AFTER = 4;   // seconds standing still before it starts cleaning its legs
const SLEEP_AFTER = 22;  // ...and before it nods off

export class Spider {
  x: number; y: number; vx = 0; vy = 0; heading = -Math.PI / 2; speed = 0;
  skin: SkinId = 'classic';
  accessory: AccessoryId = 'none';
  /** fired when a foot lands; strength 0..1 follows body speed */
  onStep: ((strength: number) => void) | null = null;
  onWake: (() => void) | null = null;
  onSleep: (() => void) | null = null;
  pose: Pose = 'awake';

  private L = 0; private R = 0; private thigh = 0; private shin = 0;
  private sx = 0; private sy = 0; private hasSmooth = false;
  private anchorX: number;
  private legs: Leg[] = [];
  private lastGroup: 0 | 1 = 1;
  private sinceStop = 99;
  private rng: () => number;
  private time = 0; private still = 0; private slept = false;
  private startleT = 0; private spinT = 0; private hopT = 0; private hopDur = 0.5;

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
  /** body length unit (also the scale of everything drawn) */
  get size() { return this.L; }
  /** where its mouth is: flies get caught here */
  mouth() { return { x: this.x + Math.cos(this.heading) * 0.62 * this.L, y: this.y + Math.sin(this.heading) * 0.62 * this.L }; }

  reset(x: number, y: number) {
    this.x = x; this.y = y; this.vx = this.vy = 0; this.hasSmooth = false; this.anchorX = x;
    this.still = 0; this.pose = 'awake';
    this.placeHips();
    for (const g of this.legs) { const r = this.rest(g); g.fx = r[0]; g.fy = r[1]; g.stepping = false; }
    this.solve();
  }

  // ----- little performances -----
  /** a quick spin with a hop */
  trick() {
    this.spinT = 0.75; this.hopDur = 0.75; this.hopT = 0.75; this.still = 0;
  }
  /** jumps back with a "!" */
  startle() {
    this.startleT = 0.55; this.hopDur = 0.3; this.hopT = 0.3; this.still = 0;
    this.vx -= Math.cos(this.heading) * 380; this.vy -= Math.sin(this.heading) * 380;
  }

  // ----- body motion -----
  update(dtIn: number, target: { x: number; y: number } | null, speedSetting: number) {
    const dt = Math.max(dtIn, 1e-4);
    this.time += dt;
    this.startleT = Math.max(0, this.startleT - dt);
    this.hopT = Math.max(0, this.hopT - dt);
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
    if (this.spinT > 0) {
      this.spinT -= dt;
      this.heading += ((Math.PI * 2) / 0.75) * dt;
    } else if (this.speed > 25) {
      const want = Math.atan2(this.vy, this.vx);
      let d = want - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-lerp(5, 13, clamp(this.speed / 420, 0, 1)) * dt));
    }
    this.anchorX += (this.x - this.anchorX) * (1 - Math.exp(-dt / 0.3));

    // idle personality: stand still and it grooms, then naps; any movement wakes it with a start
    const wasAsleep = this.pose === 'sleep';
    if (this.speed > 12 || this.spinT > 0) {
      this.still = 0;
      if (wasAsleep) { this.startle(); this.onWake?.(); }
    } else this.still += dt;
    this.pose = this.still > SLEEP_AFTER ? 'sleep' : this.still > GROOM_AFTER ? 'groom' : 'awake';
    if (this.pose === 'sleep' && !this.slept) { this.slept = true; this.onSleep?.(); }
    if (this.pose !== 'sleep') this.slept = false;

    if (this.speed > 8) this.sinceStop = 0; else this.sinceStop += dt;
    this.placeHips();
    this.gait(dt);
    this.groom();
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
  /** while grooming, the two front legs are lifted to the mouth and rubbed together */
  private grooming(g: Leg) { return this.pose === 'groom' && g.idx === 0; }

  private gait(dt: number) {
    const R = this.R, reach = this.thigh + this.shin;
    let any = false;
    for (const g of this.legs) {
      if (!g.stepping || this.grooming(g)) continue;
      g.t += dt / g.dur;
      const tg = this.target(g, g.dur, true);
      if (g.t >= 1) {
        g.fx = tg[0]; g.fy = tg[1]; g.stepping = false; g.lift = 0;
        this.onStep?.(clamp(this.speed / 500, 0, 1));
        continue;
      }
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
        if (this.grooming(g)) continue;
        const t = this.target(g, bd, false);
        need[g.group] = Math.max(need[g.group], Math.hypot(t[0] - g.fx, t[1] - g.fy) / thr);
      }
      const other = (1 - this.lastGroup) as 0 | 1;
      let start = -1;
      if (need[other] >= 1) start = other; else if (need[this.lastGroup] >= 1.15) start = this.lastGroup;
      if (start >= 0) {
        for (const g of this.legs) {
          if (g.group !== start || this.grooming(g)) continue;
          const t = this.target(g, bd, false);
          if (Math.hypot(t[0] - g.fx, t[1] - g.fy) < 0.3 * thr) continue;
          this.startStep(g);
        }
        this.lastGroup = start as 0 | 1;
      }
    }
    for (const g of this.legs) // emergency steps
      if (!g.stepping && !this.grooming(g) && Math.hypot(g.fx - g.hx, g.fy - g.hy) > 0.985 * reach) this.startStep(g);
  }

  private groom() {
    if (this.pose !== 'groom') return;
    const c = Math.cos(this.heading), s = Math.sin(this.heading), L = this.L;
    for (const g of this.legs) {
      if (g.idx !== 0) continue;
      g.stepping = false;
      const ph = this.time * 13 + (g.side > 0 ? 0 : 1.7);
      const F = 0.58 * L + 0.16 * L * Math.sin(ph), S = g.side * (0.2 * L + 0.12 * L * Math.cos(ph));
      g.fx = this.x + c * F - s * S; g.fy = this.y + s * F + c * S; g.lift = 0.6;
    }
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
    const sk = skinById(this.skin);
    const L = this.L, c = Math.cos(this.heading), s = Math.sin(this.heading);
    const at = (f: number, sd: number): [number, number] => [this.x + c * f * L - s * sd * L, this.y + s * f * L + c * sd * L];
    ctx.save();
    ctx.translate(ox, oy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const ab = at(-0.86, 0);

    // silk thread (stays attached to the top of the screen)
    ctx.strokeStyle = 'rgba(24, 22, 20, 0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(this.anchorX, topY);
    ctx.quadraticCurveTo(this.anchorX, topY + (ab[1] - topY) * 0.6, ab[0], ab[1]); ctx.stroke();

    // hop / breathe / startle squash: scales the whole spider around its body
    let k = 1;
    if (this.hopT > 0) k *= 1 + 0.22 * Math.sin(Math.PI * (1 - this.hopT / this.hopDur));
    if (this.pose === 'sleep') k *= 1 + 0.045 * Math.sin(this.time * 1.8);
    ctx.save();
    ctx.translate(this.x, this.y); ctx.scale(k, k); ctx.translate(-this.x, -this.y);
    ctx.globalAlpha = sk.alpha;
    if (sk.glow) { ctx.shadowColor = sk.glow; ctx.shadowBlur = 10; }

    // web lines
    ctx.strokeStyle = sk.web; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const g of this.legs) { ctx.moveTo(this.x, this.y); ctx.lineTo(g.kx, g.ky); }
    for (let i = 0; i < 8; i += 4) for (let j = 0; j < 3; j++) {
      const p = this.legs[i + j], q = this.legs[i + j + 1];
      ctx.moveTo(p.kx, p.ky); ctx.lineTo(q.kx, q.ky);
    }
    ctx.stroke();

    // legs
    ctx.strokeStyle = sk.leg; ctx.lineWidth = sk.legW;
    ctx.beginPath();
    for (const g of this.legs) { ctx.moveTo(g.hx, g.hy); ctx.lineTo(g.kx, g.ky); ctx.lineTo(g.fx, g.fy); }
    ctx.stroke();

    // joint dots
    ctx.fillStyle = sk.knee;
    ctx.beginPath();
    for (const g of this.legs) {
      ctx.moveTo(g.kx + 2, g.ky); ctx.arc(g.kx, g.ky, 2, 0, Math.PI * 2);
      const r = 2 + 0.6 * g.lift;
      ctx.moveTo(g.fx + r, g.fy); ctx.arc(g.fx, g.fy, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';

    // pedipalps
    ctx.strokeStyle = sk.id === 'ghost' ? '#9aa0bc' : '#1c1c1c'; ctx.lineWidth = 1.6;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      const p0 = at(0.4, 0.08 * sd), p1 = at(0.56, 0.15 * sd), p2 = at(0.68, 0.12 * sd);
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }

    // abdomen
    if (sk.glow) { ctx.shadowColor = sk.glow; ctx.shadowBlur = 8; }
    const grad = ctx.createLinearGradient(0, ab[1] - 0.95 * L, 0, ab[1] + 0.95 * L);
    grad.addColorStop(0, sk.body[0]); grad.addColorStop(0.5, sk.body[1]); grad.addColorStop(1, sk.body[2]);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.fill();
    if (sk.outline) { ctx.strokeStyle = sk.outline; ctx.lineWidth = 1.2; ctx.stroke(); }
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';

    // markings on the abdomen (they turn with the body)
    if (sk.mark) {
      ctx.save();
      ctx.translate(ab[0], ab[1]); ctx.rotate(this.heading);
      if (sk.mark === 'hourglass') {
        ctx.fillStyle = '#e5322d';
        ctx.beginPath();
        ctx.moveTo(-0.3 * L, -0.15 * L); ctx.lineTo(-0.3 * L, 0.15 * L); ctx.lineTo(-0.02 * L, 0);
        ctx.moveTo(0.3 * L, -0.15 * L); ctx.lineTo(0.3 * L, 0.15 * L); ctx.lineTo(0.02 * L, 0);
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(232, 214, 176, 0.55)'; ctx.lineWidth = Math.max(1.2, 0.09 * L);
        ctx.beginPath();
        for (const px of [-0.5, -0.12, 0.26]) { ctx.moveTo(px * L, -0.26 * L); ctx.lineTo(px * L, 0.26 * L); }
        ctx.stroke();
      }
      ctx.restore();
    }

    // head
    const hd = at(0.16, 0);
    ctx.fillStyle = sk.head;
    ctx.beginPath(); ctx.ellipse(hd[0], hd[1], 0.3 * L, 0.26 * L, this.heading, 0, Math.PI * 2); ctx.fill();
    if (sk.outline) { ctx.strokeStyle = sk.outline; ctx.lineWidth = 1.2; ctx.stroke(); }

    // eyes
    if (sk.eyes !== 'none') {
      ctx.save();
      ctx.translate(hd[0], hd[1]); ctx.rotate(this.heading);
      const asleep = this.pose === 'sleep';
      if (sk.eyes === 'jumper') {
        for (const sd of [-1, 1]) {
          ctx.fillStyle = '#fbfaf3'; ctx.beginPath(); ctx.ellipse(0.12 * L, sd * 0.1 * L, 0.1 * L, 0.095 * L, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#0d0b09'; ctx.beginPath(); ctx.ellipse(0.15 * L, sd * 0.1 * L, asleep ? 0.1 * L : 0.058 * L, asleep ? 0.015 * L : 0.058 * L, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#0d0b09'; ctx.beginPath(); ctx.arc(0.04 * L, sd * 0.21 * L, 0.04 * L, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        ctx.fillStyle = sk.glow ?? '#333';
        if (sk.glow) { ctx.shadowColor = sk.glow; ctx.shadowBlur = 6; }
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(0.14 * L, sd * 0.09 * L, 0.04 * L, 0, Math.PI * 2); ctx.fill(); }
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    }

    // glossy highlight, fixed toward the screen's top-left (does not rotate)
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.clip();
    const hx = ab[0] - 0.35 * L, hy = ab[1] - 0.2 * L;
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.75 * L);
    hg.addColorStop(0, `rgba(255,255,255,${0.42 * sk.hi})`); hg.addColorStop(0.35, `rgba(255,255,255,${0.12 * sk.hi})`); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; ctx.fillRect(ab[0] - L * 1.2, ab[1] - L * 1.2, L * 2.4, L * 2.4);
    ctx.restore();

    ctx.globalAlpha = 1;
    this.drawAccessory(ctx, hd, ab);
    ctx.restore(); // scale

    // sleepy Zs and the startled "!" float free of the squash
    if (this.pose === 'sleep') this.drawZzz(ctx, hd);
    if (this.startleT > 0) this.drawBang(ctx, hd);
    ctx.restore();
  }

  private drawAccessory(ctx: CanvasRenderingContext2D, hd: [number, number], ab: [number, number]) {
    const L = this.L;
    if (this.accessory === 'none') return;
    ctx.save();
    ctx.lineJoin = 'round';
    if (this.accessory === 'shades') {
      ctx.translate(hd[0], hd[1]); ctx.rotate(this.heading);
      ctx.fillStyle = '#0b0b0d'; ctx.strokeStyle = '#0b0b0d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0.06 * L, -0.15 * L); ctx.lineTo(0.06 * L, 0.15 * L); ctx.stroke();
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0.1 * L, sd * 0.17 * L, 0.17 * L, 0.13 * L, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0.04 * L, sd * 0.17 * L - 0.04 * L, 0.05 * L, 0.03 * L, -0.5, 0, Math.PI * 2); ctx.fill(); }
    } else if (this.accessory === 'bowtie') {
      const nx = this.x - Math.cos(this.heading) * 0.12 * L, ny = this.y - Math.sin(this.heading) * 0.12 * L;
      ctx.translate(nx, ny); ctx.rotate(this.heading);
      ctx.fillStyle = '#d6231f'; ctx.strokeStyle = '#14110f'; ctx.lineWidth = 1.4;
      for (const sd of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-0.17 * L, sd * 0.42 * L); ctx.lineTo(0.17 * L, sd * 0.42 * L); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#8f1512'; ctx.beginPath(); ctx.arc(0, 0, 0.085 * L, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (this.accessory === 'partyhat') {
      ctx.translate(hd[0], hd[1] - 0.12 * L); // hats stay upright on screen
      ctx.fillStyle = '#ff6996'; ctx.strokeStyle = '#14110f'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-0.32 * L, 0); ctx.lineTo(0.05 * L, -1.25 * L); ctx.lineTo(0.32 * L, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#ffd21f'; ctx.fillRect(-0.4 * L, -0.42 * L, 0.8 * L, 0.15 * L);
      ctx.fillStyle = '#5ce1d6'; ctx.fillRect(-0.4 * L, -0.78 * L, 0.8 * L, 0.15 * L);
      ctx.restore();
      ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(0.05 * L, -1.28 * L, 0.13 * L, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (this.accessory === 'crown') {
      ctx.translate(hd[0], hd[1] - 0.34 * L);
      ctx.fillStyle = '#ffd21f'; ctx.strokeStyle = '#14110f'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-0.4 * L, 0); ctx.lineTo(-0.46 * L, -0.66 * L); ctx.lineTo(-0.22 * L, -0.34 * L); ctx.lineTo(0, -0.8 * L);
      ctx.lineTo(0.22 * L, -0.34 * L); ctx.lineTo(0.46 * L, -0.66 * L); ctx.lineTo(0.4 * L, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d6231f';
      for (const px of [-0.46, 0, 0.46]) { ctx.beginPath(); ctx.arc(px * L, (px === 0 ? -0.8 : -0.66) * L, 0.065 * L, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
    void ab;
  }

  private drawZzz(ctx: CanvasRenderingContext2D, hd: [number, number]) {
    const L = this.L;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const ph = (this.time * 0.45 + i / 3) % 1;
      const size = (0.42 + 0.4 * ph) * L * 1.2;
      ctx.font = `800 ${size.toFixed(1)}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.globalAlpha = Math.sin(Math.PI * ph) * 0.9;
      const x = hd[0] + 0.5 * L + ph * 0.9 * L + Math.sin(this.time * 2 + i) * 0.08 * L, y = hd[1] - 0.5 * L - ph * 1.8 * L;
      ctx.lineWidth = 3; ctx.strokeStyle = '#fffaf0'; ctx.strokeText('Z', x, y);
      ctx.fillStyle = '#3a4db3'; ctx.fillText('Z', x, y);
    }
    ctx.restore();
  }

  private drawBang(ctx: CanvasRenderingContext2D, hd: [number, number]) {
    const L = this.L, a = clamp(this.startleT / 0.2, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const x = hd[0], y = hd[1] - 1.15 * L, r = 0.36 * L;
    ctx.fillStyle = '#d6231f'; ctx.strokeStyle = '#14110f'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fffaf0'; ctx.font = `900 ${(r * 1.4).toFixed(1)}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, y + 1);
    ctx.restore();
  }
}
