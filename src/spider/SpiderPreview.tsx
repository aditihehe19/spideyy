import { useEffect, useRef } from 'react';
import { Spider } from './Spider';
import { mulberry32 } from '../marks/rand';
import { getSettings } from '../settings';

/** Live preview of the real spider, wandering a figure eight over faint text bars. Only runs while the panel is open. */
export default function SpiderPreview({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!active) return;
    const c = ref.current!, ctx = c.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1, h = 120;
    let w = c.clientWidth || 240;
    c.width = w * dpr; c.height = h * dpr;
    const rnd = mulberry32(7);
    const bars = Array.from({ length: 9 }, (_, i) => ({ y: 10 + i * 12.5, w: (0.55 + rnd() * 0.4) * (w - 24) }));
    const sp = new Spider(11, 3, w / 2, h / 2);
    let raf = 0, last = 0, t = 0, u = 0;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, last ? (ts - last) / 1000 : 1 / 60); last = ts; t += dt;
      const moving = t % 7 < 6;
      if (moving) u += dt * 0.8;
      sp.update(dt, moving ? { x: w / 2 + w * 0.3 * Math.sin(u), y: h / 2 + h * 0.26 * Math.sin(2 * u) } : null, getSettings().speed);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ececec';
      for (const b of bars) ctx.fillRect(12, b.y, b.w, 4);
      sp.draw(ctx, 0, 0, 0);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return <canvas ref={ref} className="preview" style={{ height: 120 }} />;
}
