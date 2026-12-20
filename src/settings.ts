export type ThemeMode = 'blend' | 'decker' | 'widgets';
export type DocFontMode = 'zine' | 'editorial' | 'mono';
export type MarkerMode = 'mix' | 'pink' | 'cyan' | 'yellow' | 'orange';

export interface Settings {
  speed: number;
  density: number;
  panelOpen: boolean;
  theme: ThemeMode;
  docFont: DocFontMode;
  marker: MarkerMode;
}

const KEY = 'paper-crawler:settings';
const DEFAULTS: Settings = {
  speed: 0.6,
  density: 0.48,
  panelOpen: true,
  theme: 'blend',
  docFont: 'zine',
  marker: 'mix',
};

const num = (v: unknown, a: number, b: number, d: number) =>
  typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : d;

const THEMES = ['blend', 'decker', 'widgets'] as const;
const FONTS = ['zine', 'editorial', 'mono'] as const;
const MARKERS = ['mix', 'pink', 'cyan', 'yellow', 'orange'] as const;

function read(): Settings {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      speed: num(o.speed, 0, 1, DEFAULTS.speed),
      density: num(o.density, 0.1, 0.9, DEFAULTS.density),
      panelOpen: typeof o.panelOpen === 'boolean' ? o.panelOpen : true,
      theme: pick(o.theme, THEMES, DEFAULTS.theme),
      docFont: pick(o.docFont, FONTS, DEFAULTS.docFont),
      marker: pick(o.marker, MARKERS, DEFAULTS.marker),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let snapshot = read();
const listeners = new Set<() => void>();

export const getSettings = () => snapshot;
export const subscribeSettings = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function updateSettings(p: Partial<Settings>) {
  snapshot = { ...snapshot, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    /* ignore */
  }
  if (p.theme) document.documentElement.dataset.theme = snapshot.theme;
  listeners.forEach((f) => f());
}

// Apply initial theme right on load
if (typeof document !== 'undefined') {
  document.documentElement.dataset.theme = snapshot.theme;
}
