export interface Settings { speed: number; density: number; panelOpen: boolean }
const KEY = 'paper-crawler:settings';
const DEFAULTS: Settings = { speed: 0.6, density: 0.42, panelOpen: true };
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

function read(): Settings {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { speed: num(o.speed, 0, 1, DEFAULTS.speed), density: num(o.density, 0.1, 0.9, DEFAULTS.density), panelOpen: typeof o.panelOpen === 'boolean' ? o.panelOpen : true };
  } catch { return { ...DEFAULTS }; }
}
let snapshot = read();
const listeners = new Set<() => void>();
export const getSettings = () => snapshot;
export const subscribeSettings = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export function updateSettings(p: Partial<Settings>) {
  snapshot = { ...snapshot, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(snapshot)); } catch { /* ignore */ }
  listeners.forEach((f) => f());
}
