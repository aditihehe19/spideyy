/** Juice: confetti made of tiny spiders (canvas, viewport coordinates) and comic bursts, a combo chip and screen shake (DOM). */
const COLORS = ['#ff6996', '#5ce1d6', '#ffd21f', '#f47a49', '#14110f', '#c21f1d'];

interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; rot: number; vr: number; color: string; size: number; kind: 'mini' | 'star' }

export class Fx {
  private parts: P[] = [];
  get active() { return this.parts.length > 0; }

  confetti(x: number, y: number, n = 24, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1, v = (160 + Math.random() * 360) * power;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 1.1 + Math.random() * 0.8, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12,
        color: COLORS[i % COLORS.length], size: 7 + Math.random() * 7, kind: 'mini' });
    }
  }
  stars(x: number, y: number, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, v = 80 + Math.random() * 120;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.5 + Math.random() * 0.3, rot: 0, vr: 0, color: '#ffd21f', size: 4 + Math.random() * 3, kind: 'star' });
    }
  }
  update(dt: number) {
    for (const p of this.parts) {
      p.life += dt; p.vy += (p.kind === 'mini' ? 620 : 0) * dt; p.vx *= Math.exp(-0.8 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
  }
  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (p.max - p.life) * 3);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.strokeStyle = p.color; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      if (p.kind === 'star') {
        ctx.beginPath(); ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.3, -p.size * 0.3); ctx.lineTo(p.size, 0); ctx.lineTo(p.size * 0.3, p.size * 0.3);
        ctx.lineTo(0, p.size); ctx.lineTo(-p.size * 0.3, p.size * 0.3); ctx.lineTo(-p.size, 0); ctx.lineTo(-p.size * 0.3, -p.size * 0.3); ctx.closePath(); ctx.fill();
      } else {
        const s = p.size;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.5, s * 0.34, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(s * 0.55, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath();
        for (const sd of [-1, 1]) for (const k of [-0.25, 0.05, 0.35]) { ctx.moveTo(k * s, 0); ctx.lineTo(k * s + 0.2 * s, sd * 0.75 * s); }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export type BurstKind = 'pow' | 'big' | 'good';

/** DOM layer that sits over the viewport: comic bursts, the combo chip and screen shake. */
export class FxLayer {
  private el: HTMLElement;
  private chip: HTMLElement;
  private chipTimer: ReturnType<typeof setTimeout> | null = null;
  constructor(private host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'fx-layer';
    this.chip = document.createElement('div');
    this.chip.className = 'combo-chip';
    this.chip.hidden = true;
    this.el.appendChild(this.chip);
    host.appendChild(this.el);
  }
  burst(text: string, x: number, y: number, kind: BurstKind = 'pow') {
    const b = document.createElement('div');
    b.className = `fx-burst ${kind}`;
    b.textContent = text;
    b.style.left = `${Math.max(60, Math.min(this.host.clientWidth - 60, x))}px`;
    b.style.top = `${Math.max(30, y)}px`;
    b.style.setProperty('--tilt', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
    this.el.appendChild(b);
    setTimeout(() => b.remove(), 1000);
  }
  combo(n: number) {
    if (n < 3) return;
    this.chip.hidden = false;
    this.chip.textContent = `COMBO ×${n}`;
    this.chip.classList.toggle('hot', n >= 15);
    this.chip.style.animation = 'none'; void this.chip.offsetWidth; this.chip.style.animation = '';
    if (this.chipTimer) clearTimeout(this.chipTimer);
    this.chipTimer = setTimeout(() => { this.chip.hidden = true; }, 1500);
  }
  shake() {
    const t = this.host.parentElement ?? this.host;
    t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake');
    setTimeout(() => t.classList.remove('shake'), 420);
  }
  destroy() { if (this.chipTimer) clearTimeout(this.chipTimer); this.el.remove(); }
}
