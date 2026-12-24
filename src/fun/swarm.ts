import { Spider } from '../spider/Spider';
import { SKINS } from './skins';

interface Mini { s: Spider; tx: number; ty: number; retarget: number }

/** The Konami-code easter egg: a dozen tiny spiders in every skin scurry across the screen, then leave. */
export class Swarm {
  private list: Mini[] = [];
  private t = 0;
  get active() { return this.list.length > 0; }

  start(w: number, h: number, count = 14) {
    this.list = []; this.t = 0;
    for (let i = 0; i < count; i++) {
      const side = i % 4;
      const x = side === 0 ? -20 : side === 1 ? w + 20 : Math.random() * w, y = side === 2 ? -20 : side === 3 ? h + 20 : Math.random() * h;
      const s = new Spider(10 + Math.random() * 4, 100 + i, x, y);
      s.skin = SKINS[i % SKINS.length].id;
      this.list.push({ s, tx: Math.random() * w, ty: Math.random() * h, retarget: Math.random() * 1.2 });
    }
  }

  update(dt: number, w: number, h: number) {
    if (!this.list.length) return;
    this.t += dt;
    const leaving = this.t > 7;
    for (const m of this.list) {
      m.retarget -= dt;
      if (leaving) {
        const dx = m.s.x - w / 2, dy = m.s.y - h / 2; // head for the nearest side
        if (Math.abs(dx) / w > Math.abs(dy) / h) { m.tx = dx < 0 ? -80 : w + 80; m.ty = m.s.y; } else { m.ty = dy < 0 ? -80 : h + 80; m.tx = m.s.x; }
      } else if (m.retarget <= 0 || Math.hypot(m.tx - m.s.x, m.ty - m.s.y) < 30) {
        m.tx = 20 + Math.random() * (w - 40); m.ty = 20 + Math.random() * (h - 40); m.retarget = 0.8 + Math.random() * 1.5;
      }
      m.s.update(dt, { x: m.tx, y: m.ty }, 0.85);
    }
    if (leaving) this.list = this.list.filter((m) => m.s.x > -70 && m.s.x < w + 70 && m.s.y > -70 && m.s.y < h + 70);
    if (this.t > 12) this.list = [];
  }

  /** viewport coordinates */
  draw(ctx: CanvasRenderingContext2D) {
    for (const m of this.list) m.s.draw(ctx, 0, 0, -1e5);
  }
}
