import { beforeEach, describe, expect, it } from 'vitest';
import { Spider } from '../src/spider/Spider';
import { Flies, type Area } from '../src/fun/flies';
import { Konami } from '../src/fun/konami';
import { sfx } from '../src/fun/audio';
import { ACCESSORIES, SKINS, isUnlocked, skinById } from '../src/fun/skins';
import { BADGES, award, count, flush, getProgress, levelOf, onProgressEvent, resetProgress, touchDay, unlocksAt, xpAt, type ProgressEvent } from '../src/fun/progress';

const idle = (s: Spider, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 30) s.update(1 / 30, null, 0.6); };

describe('spider personality', () => {
  it('grooms after standing still, then falls asleep once', () => {
    const s = new Spider(29, 1, 200, 200);
    let slept = 0; s.onSleep = () => { slept++; };
    expect(s.pose).toBe('awake');
    idle(s, 5); expect(s.pose).toBe('groom');
    idle(s, 20); expect(s.pose).toBe('sleep');
    idle(s, 10); expect(slept).toBe(1);
  });
  it('wakes with a start when it is called away', () => {
    const s = new Spider(29, 1, 200, 200);
    let woke = 0; s.onWake = () => { woke++; };
    idle(s, 25); expect(s.pose).toBe('sleep');
    for (let i = 0; i < 20; i++) s.update(1 / 30, { x: 600, y: 200 }, 0.8);
    expect(s.pose).toBe('awake'); expect(woke).toBe(1);
  });
  it('spins a full turn during a trick, staying put', () => {
    const s = new Spider(29, 1, 200, 200);
    const h0 = s.heading;
    s.trick();
    idle(s, 0.8);
    expect(Math.abs(s.heading - (h0 + Math.PI * 2))).toBeLessThan(0.5);
    expect(Math.hypot(s.x - 200, s.y - 200)).toBeLessThan(5);
  });
  it('draws every skin and accessory without throwing', () => {
    const calls: string[] = [];
    const g = { addColorStop() {} };
    const ctx = new Proxy({}, { get: (_t, k: string) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => g : () => { calls.push(k); }), set: () => true }) as unknown as CanvasRenderingContext2D;
    const s = new Spider(29, 1, 100, 100);
    for (const sk of SKINS) for (const a of ACCESSORIES) { s.skin = sk.id; s.accessory = a.id; s.draw(ctx, 0, 0, 0); }
    idle(s, 25); s.draw(ctx, 0, 0, 0); // asleep: zzz
    expect(calls.length).toBeGreaterThan(100);
  });
});

describe('flies', () => {
  const area: Area = { x0: 0, y0: 0, x1: 800, y1: 600 };
  it('spawn when enabled, vanish when disabled', () => {
    const f = new Flies(3);
    f.update(2, area, { x: 400, y: 300, mouth: { x: 410, y: 300 }, size: 25 }, true, () => undefined);
    expect(f.list.length).toBeGreaterThan(0);
    f.update(0.1, area, { x: 400, y: 300, mouth: { x: 410, y: 300 }, size: 25 }, false, () => undefined);
    expect(f.list.length).toBe(0);
  });
  it('get wrapped when they reach the mouth, then disappear', () => {
    const f = new Flies(3);
    const far = { x: -999, y: -999, mouth: { x: -999, y: -999 }, size: 25 };
    f.update(2, area, far, true, () => undefined);
    const fly = f.list[0];
    let caught = 0;
    f.update(0.01, area, { x: fly.x, y: fly.y, mouth: { x: fly.x, y: fly.y }, size: 25 }, true, () => { caught++; });
    expect(caught).toBe(1); expect(fly.state).toBe('wrapped');
    f.update(1.3, area, far, true, () => undefined);
    expect(f.list.includes(fly)).toBe(false);
  });
  it('flee from a nearby spider', () => {
    const f = new Flies(5);
    f.update(2, area, { x: -999, y: -999, mouth: { x: -999, y: -999 }, size: 25 }, true, () => undefined);
    const fly = f.list[0]; fly.x = 400; fly.y = 300; fly.a = Math.PI; // heading left, spider on its left
    const d0 = Math.hypot(fly.x - 360, fly.y - 300);
    for (let i = 0; i < 20; i++) f.update(1 / 60, area, { x: 360, y: 300, mouth: { x: 380, y: 300 }, size: 5 }, true, () => undefined);
    expect(Math.hypot(fly.x - 360, fly.y - 300)).toBeGreaterThan(d0);
  });
});

describe('progress, levels and badges', () => {
  beforeEach(() => resetProgress());
  it('has sensible level maths', () => {
    expect(levelOf(0)).toBe(1); expect(levelOf(xpAt(2))).toBe(2); expect(levelOf(xpAt(5) - 1)).toBe(4);
    expect(unlocksAt(4).some((u) => u.includes('Neon'))).toBe(true);
  });
  it('emits level-up events with what was unlocked', () => {
    const ev: ProgressEvent[] = []; const off = onProgressEvent((e) => ev.push(e));
    award(xpAt(3));
    off();
    const levels = ev.filter((e) => e.type === 'level');
    expect(levels.map((e) => e.type === 'level' && e.level)).toEqual([2, 3]);
    expect(levels.some((e) => e.type === 'level' && e.unlocks.length > 0)).toBe(true);
  });
  it('awards badges once, from counters', () => {
    const ev: ProgressEvent[] = []; const off = onProgressEvent((e) => ev.push(e));
    count('marks'); count('marks');
    off();
    expect(ev.filter((e) => e.type === 'badge' && e.badge.id === 'first-mark')).toHaveLength(1);
    count('flies', 10);
    flush();
    expect(getProgress().badges['bug10']).toBeTruthy();
  });
  it('gives the night-owl badge only late at night', () => {
    count('marks', 1, new Date(2026, 0, 5, 14, 0));
    expect(getProgress().badges['night-owl']).toBeUndefined();
    count('marks', 1, new Date(2026, 0, 5, 23, 30)); flush();
    expect(getProgress().badges['night-owl']).toBeTruthy();
  });
  it('tracks reading streaks across days and resets after a gap', () => {
    touchDay(new Date(2026, 0, 1, 9)); touchDay(new Date(2026, 0, 1, 20)); flush();
    expect(getProgress().streak).toBe(1);
    touchDay(new Date(2026, 0, 2, 9)); touchDay(new Date(2026, 0, 3, 9)); flush();
    expect(getProgress().streak).toBe(3); expect(getProgress().badges['streak3']).toBeTruthy();
    touchDay(new Date(2026, 0, 6, 9)); flush();
    expect(getProgress().streak).toBe(1); expect(getProgress().bestStreak).toBe(3);
  });
  it('every badge is reachable', () => { expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length); });
});

describe('skins and unlocks', () => {
  it('gate skins and accessories by level', () => {
    expect(isUnlocked(1, skinById('classic'))).toBe(true);
    expect(isUnlocked(1, skinById('neon'))).toBe(false);
    expect(isUnlocked(4, skinById('neon'))).toBe(true);
    expect(isUnlocked(6, ACCESSORIES.find((a) => a.id === 'crown')!)).toBe(false);
    expect(skinById('nonsense').id).toBe('classic');
  });
});

describe('konami code', () => {
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  it('triggers on the full sequence and only swallows the last two keys', () => {
    const k = new Konami();
    const out = seq.map((x) => k.feed(x));
    expect(out.slice(0, 8).every((r) => r === 'pass')).toBe(true);
    expect(out[8]).toBe('consumed'); expect(out[9]).toBe('trigger');
  });
  it('resets on a wrong key, and lets b and a work normally on their own', () => {
    const k = new Konami();
    expect(k.feed('b')).toBe('pass'); expect(k.feed('a')).toBe('pass');
    for (const x of seq.slice(0, 8)) k.feed(x);
    expect(k.feed('x')).toBe('pass');
    expect(k.feed('b')).toBe('pass');
  });
});

describe('sound engine', () => {
  it('is silent and harmless until unlocked (and in environments without audio)', () => {
    expect(() => { sfx.step(1); sfx.thwip(); sfx.mark(5); sfx.combo(1); sfx.levelUp(); sfx.boom(); sfx.chomp(); sfx.unlock(); sfx.configure(true, 0.4); sfx.whee(); }).not.toThrow();
    expect(Object.keys(sfx.played)).toHaveLength(0);
  });
});
