import { ACCESSORIES, SKINS, type AccessoryId, type SkinId } from './fun/skins';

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
  /** Calm motion: no pop, wipe or shimmer animations. Defaults to the OS "reduce motion" setting. */
  calm: boolean;
  /** Colour-blind-safe palette, and every marker colour also gets its own underline pattern. */
  accessible: boolean;
  // ----- playground -----
  skin: SkinId;
  accessory: AccessoryId;
  sound: boolean;
  volume: number;
  /** flies buzz around and the spider hunts them while the mouse is idle */
  bugs: boolean;
  /** the page goes dark and the spider carries a light */
  lantern: boolean;
  /** a faint silk trail follows the spider */
  trail: boolean;
}

const KEY = 'paper-crawler:settings';
const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS: Settings = {
  speed: 0.6,
  density: 0.48,
  panelOpen: true,
  theme: 'blend',
  docFont: 'zine',
  marker: 'mix',
  calm: false,
  accessible: false,
  skin: 'classic',
  accessory: 'none',
  sound: true,
  volume: 0.4,
  bugs: false,
  lantern: false,
  trail: true,
};

const num = (v: unknown, a: number, b: number, d: number) =>
  typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : d;
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

const THEMES = ['blend', 'decker', 'widgets'] as const;
const FONTS = ['zine', 'editorial', 'mono'] as const;
const MARKERS = ['mix', 'pink', 'cyan', 'yellow', 'orange'] as const;

function read(): Settings {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      speed: num(o.speed, 0, 1, DEFAULTS.speed),
      density: num(o.density, 0.1, 0.9, DEFAULTS.density),
      panelOpen: bool(o.panelOpen, true),
      theme: pick(o.theme, THEMES, DEFAULTS.theme),
      docFont: pick(o.docFont, FONTS, DEFAULTS.docFont),
      marker: pick(o.marker, MARKERS, DEFAULTS.marker),
      calm: bool(o.calm, prefersReducedMotion()),
      accessible: bool(o.accessible, false),
      skin: pick(o.skin, SKINS.map((k) => k.id) as readonly SkinId[], 'classic'),
      accessory: pick(o.accessory, ACCESSORIES.map((a) => a.id) as readonly AccessoryId[], 'none'),
      sound: bool(o.sound, true),
      volume: num(o.volume, 0, 1, 0.4),
      bugs: bool(o.bugs, false),
      lantern: bool(o.lantern, false),
      trail: bool(o.trail, true),
    };
  } catch {
    return { ...DEFAULTS, calm: prefersReducedMotion() };
  }
}

let snapshot = read();
const listeners = new Set<() => void>();

export const getSettings = () => snapshot;
export const subscribeSettings = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function applyDom(s: Settings) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.dataset.theme = s.theme;
  el.dataset.calm = s.calm ? 'on' : 'off';
  el.dataset.a11y = s.accessible ? 'on' : 'off';
}

/** The floating overlay runs on other sites, so it reads these three from extension storage. */
function mirrorToExtension(s: Settings) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ spideySettings: { speed: s.speed, density: s.density, marker: s.marker, skin: s.skin, accessory: s.accessory } });
    }
  } catch {
    /* not running as an extension */
  }
}

export function updateSettings(p: Partial<Settings>) {
  snapshot = { ...snapshot, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    /* ignore */
  }
  applyDom(snapshot);
  mirrorToExtension(snapshot);
  listeners.forEach((f) => f());
}

// Apply the stored look right on load, and make sure the overlay has values even before the first change
applyDom(snapshot);
mirrorToExtension(snapshot);
