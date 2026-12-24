import { mulberry32 } from '../marks/rand';

export interface Fly { x: number; y: number; a: number; speed: number; seed: number; t: number; state: 'free' | 'wrapped'; wrapT: number }
export interface Area { x0: number; y0: number; x1: number; y1: number }
interface Hunter { x: number; y: number; mouth: { x: number; y: number }; size: number }

const MAX_FLIES = 3;
const FLEE_RANGE = 150;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** A few flies that buzz around the visible part of the page, dodge the spider, and get wrapped in silk when caught. */
export class Flies {
  list: Fly[] = [];
  private spawnT = 1.2;
  private rng: () => number;
  constructor(seed: number) { this.rng = mulberry32(seed || 7); }

  get free() { return this.list.filter((f) => f.state === 'free'); }
  nearest(x: number, y: number): Fly | null {
    let best: Fly | null = null, bd = Infinity;
    for (const f of this.list) {
      if (f.state !== 'free') continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  update(dt: number, area: Area, h: Hunter, enabled: boolean, onCatch: (f: Fly) => void) {
    if (!enabled) { this.list.length = 0; return; }
    this.spawnT -= dt;
    if (this.free.length < MAX_FLIES && this.spawnT <= 0) { this.spawn(area); this.spawnT = 2.5 + this.rng() * 3.5; }
    const cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2;
    for (const f of this.list) {
      f.t += dt;
      if (f.state === 'wrapped') { f.wrapT -= dt; continue; }
      // erratic flight: two out-of-phase sines steer the heading
      f.a += (Math.sin(f.t * 2.7 + f.seed) + Math.sin(f.t * 4.9 + f.seed * 1.7)) * 1.8 * dt;
      let sp = f.speed;
      const d = Math.hypot(f.x - h.x, f.y - h.y);
      if (d < FLEE_RANGE) { // panic: turn away and speed up
        f.a += angDiff(Math.atan2(f.y - h.y, f.x - h.x), f.a) * (1 - Math.exp(-6 * dt));
        sp *= 1 + (1 - d / FLEE_RANGE) * 1.6;
      }
      const m = 24;
      if (f.x < area.x0 + m || f.x > area.x1 - m || f.y < area.y0 + m || f.y > area.y1 - m)
        f.a += angDiff(Math.atan2(cy - f.y, cx - f.x), f.a) * (1 - Math.exp(-4 * dt));
      f.x = clamp(f.x + Math.cos(f.a) * sp * dt, area.x0, area.x1);
      f.y = clamp(f.y + Math.sin(f.a) * sp * dt, area.y0, area.y1);
      if (Math.hypot(f.x - h.mouth.x, f.y - h.mouth.y) < 0.9 * h.size || d < 0.45 * h.size) {
        f.state = 'wrapped'; f.wrapT = 1.2;
        onCatch(f);
      }
    }
    this.list = this.list.filter((f) => f.state === 'free' || f.wrapT > 0);
  }

  private spawn(area: Area) {
    const side = Math.floor(this.rng() * 3); // top or either side
    const x = side === 0 ? area.x0 + this.rng() * (area.x1 - area.x0) : side === 1 ? area.x0 : area.x1;
    const y = side === 0 ? area.y0 : area.y0 + this.rng() * (area.y1 - area.y0) * 0.6;
    const cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2;
    this.list.push({ x, y, a: Math.atan2(cy - y, cx - x) + (this.rng() - 0.5), speed: 70 + this.rng() * 60, seed: this.rng() * 100, t: 0, state: 'free', wrapT: 0 });
  }

  /** draws in page coordinates; (ox, oy) maps them to the canvas */
  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, scale: number) {
    ctx.save(); ctx.translate(ox, oy);
    for (const f of this.list) {
      ctx.save(); ctx.translate(f.x, f.y);
      if (f.state === 'wrapped') {
        const k = Math.min(1, f.wrapT / 0.3), r = 7 * scale * (0.35 + 0.65 * k);
        ctx.rotate(Math.sin(f.t * 18) * 0.18);
        ctx.fillStyle = '#f4f4f7'; ctx.strokeStyle = 'rgba(90,90,105,0.75)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r * 0.8, -r * 0.5); ctx.lineTo(r * 0.8, r * 0.5); ctx.moveTo(-r * 0.8, r * 0.1); ctx.lineTo(r * 0.5, -r * 0.8); ctx.moveTo(-r * 0.3, r * 0.9); ctx.lineTo(r * 0.3, -r * 0.9); ctx.stroke();
      } else {
        ctx.rotate(f.a); ctx.scale(scale, scale);
        ctx.fillStyle = 'rgba(214,228,255,0.62)'; ctx.strokeStyle = 'rgba(70,80,110,0.7)'; ctx.lineWidth = 0.8;
        for (const sd of [-1, 1]) {
          ctx.save(); ctx.translate(-1.5, sd * 2.4); ctx.rotate(sd * (0.7 + 0.55 * Math.sin(f.t * 75)));
          ctx.beginPath(); ctx.ellipse(-3, 0, 5.4, 2.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
        }
        ctx.fillStyle = '#1b1b1f';
        ctx.beginPath(); ctx.ellipse(0, 0, 4.4, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(4.6, 0, 1.7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d6231f'; ctx.beginPath(); ctx.arc(5.4, -0.8, 0.5, 0, Math.PI * 2); ctx.arc(5.4, 0.8, 0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
