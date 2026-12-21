import { describe, expect, it } from 'vitest';
import { Spider } from '../src/spider/Spider';
import { fnv1a, rand01 } from '../src/marks/rand';

interface Internals { legs: { stepping: boolean; fx: number; fy: number; hx: number; hy: number; kx: number; ky: number }[]; thigh: number; shin: number }

describe('spider gait', () => {
  it('always keeps at least four feet planted, never overstretches, and settles', () => {
    const s = new Spider(29, 42, 400, 400);
    const it = s as unknown as Internals;
    const reach = it.thigh + it.shin;
    let minPlanted = 8, maxStretch = 0;
    for (let i = 0; i < 60 * 20; i++) {
      const t = i / 60;
      s.update(1 / 60, t < 12 ? { x: 400 + 300 * Math.sin(t * 0.8), y: 400 + 150 * Math.sin(t * 1.6) } : null, 0.6);
      expect(Number.isFinite(s.x) && Number.isFinite(it.legs[0].kx)).toBe(true);
      minPlanted = Math.min(minPlanted, it.legs.filter((l) => !l.stepping).length);
      for (const l of it.legs) maxStretch = Math.max(maxStretch, Math.hypot(l.fx - l.hx, l.fy - l.hy) / reach);
    }
    expect(minPlanted).toBeGreaterThanOrEqual(4);
    expect(maxStretch).toBeLessThan(1);
    expect(s.speed).toBe(0);
  });
});

describe('deterministic randomness', () => {
  it('gives the same value for the same inputs, in [0,1)', () => {
    const seed = fnv1a('1706.03762');
    expect(rand01(seed, 17, 1)).toBe(rand01(seed, 17, 1));
    expect(rand01(seed, 17, 1)).not.toBe(rand01(seed, 18, 1));
    for (let i = 0; i < 500; i++) { const v = rand01(seed, i, 2); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});
