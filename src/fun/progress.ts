import { ACCESSORIES, SKINS } from './skins';

export interface ProgressData {
  xp: number; marks: number; thwips: number; flies: number; tricks: number; cocoons: number;
  obliterates: number; naps: number; lantern: number; konami: number;
  streak: number; bestStreak: number; lastDay: string | null;
  badges: Record<string, number>;
}
export type CounterKey = 'marks' | 'thwips' | 'flies' | 'tricks' | 'cocoons' | 'obliterates' | 'naps' | 'lantern' | 'konami';

export interface BadgeDef { id: string; name: string; desc: string; test: (p: ProgressData, hour: number) => boolean }
export const BADGES: BadgeDef[] = [
  { id: 'first-mark', name: 'First Blood', desc: 'Mark your first word', test: (p) => p.marks >= 1 },
  { id: 'hundred', name: 'Centurion', desc: 'Mark 100 words', test: (p) => p.marks >= 100 },
  { id: 'thousand', name: 'Highlighter Hero', desc: 'Mark 1,000 words', test: (p) => p.marks >= 1000 },
  { id: 'thwip50', name: 'Thwip Master', desc: 'THWIP 50 times', test: (p) => p.thwips >= 50 },
  { id: 'bug10', name: 'Bug Hunter', desc: 'Catch 10 flies', test: (p) => p.flies >= 10 },
  { id: 'trickster', name: 'Show-off', desc: 'Do 5 tricks', test: (p) => p.tricks >= 5 },
  { id: 'cocoon3', name: 'Mummy Maker', desc: 'Wrap 3 paragraphs in silk', test: (p) => p.cocoons >= 3 },
  { id: 'obliterator', name: 'Obliterator', desc: 'OBLITERATE 3 times', test: (p) => p.obliterates >= 3 },
  { id: 'nap', name: 'Power Nap', desc: 'Let the spider fall asleep', test: (p) => p.naps >= 1 },
  { id: 'lights', name: 'Lights Out', desc: 'Light the lantern', test: (p) => p.lantern >= 1 },
  { id: 'night-owl', name: 'Night Owl', desc: 'Mark words after 11pm', test: (p, h) => p.marks > 0 && (h >= 23 || h < 4) },
  { id: 'streak3', name: 'On a Roll', desc: 'Read 3 days in a row', test: (p) => p.streak >= 3 },
  { id: 'level5', name: 'Weaver', desc: 'Reach level 5', test: (p) => levelOf(p.xp) >= 5 },
  { id: 'konami', name: 'Cheat Code', desc: 'Find the secret', test: (p) => p.konami >= 1 },
];

const TITLES = ['Hatchling', 'Spiderling', 'Crawler', 'Weaver', 'Hunter', 'Orb-Weaver', 'Widow', 'Arachnid Royalty'];
export const levelOf = (xp: number) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 60));
export const xpAt = (level: number) => 60 * (level - 1) * (level - 1);
export const titleOf = (level: number) => TITLES[Math.min(level, TITLES.length) - 1];
export const unlocksAt = (level: number): string[] => [
  ...SKINS.filter((s) => s.level === level && level > 1).map((s) => `${s.name} skin`),
  ...ACCESSORIES.filter((a) => a.level === level && level > 1).map((a) => a.name),
];

export type ProgressEvent =
  | { type: 'level'; level: number; title: string; unlocks: string[] }
  | { type: 'badge'; badge: BadgeDef }
  | { type: 'streak'; days: number };

const KEY = 'spidey:progress';
const blank = (): ProgressData => ({ xp: 0, marks: 0, thwips: 0, flies: 0, tricks: 0, cocoons: 0, obliterates: 0, naps: 0, lantern: 0, konami: 0, streak: 0, bestStreak: 0, lastDay: null, badges: {} });

function load(): ProgressData {
  try {
    if (typeof localStorage === 'undefined') return blank();
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return o && typeof o === 'object' ? { ...blank(), ...o, badges: { ...(o.badges ?? {}) } } : blank();
  } catch { return blank(); }
}

let data = load();
let snapshot: ProgressData = { ...data, badges: { ...data.badges } };
const uiListeners = new Set<() => void>();
const eventListeners = new Set<(e: ProgressEvent) => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

function persist() {
  if (typeof localStorage === 'undefined' || saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } }, 400);
}
/** UI updates are throttled: marks arrive many times a second. */
function changed() {
  persist();
  if (notifyTimer) return;
  notifyTimer = setTimeout(flush, 200);
}
export function flush() {
  if (notifyTimer) { clearTimeout(notifyTimer); notifyTimer = null; }
  snapshot = { ...data, badges: { ...data.badges } };
  uiListeners.forEach((f) => f());
}
const emit = (e: ProgressEvent) => eventListeners.forEach((f) => f(e));

export const getProgress = () => snapshot;
export const subscribeProgress = (fn: () => void) => { uiListeners.add(fn); return () => { uiListeners.delete(fn); }; };
export const onProgressEvent = (fn: (e: ProgressEvent) => void) => { eventListeners.add(fn); return () => { eventListeners.delete(fn); }; };

function checkBadges(hour: number) {
  for (const b of BADGES) {
    if (!data.badges[b.id] && b.test(data, hour)) { data.badges[b.id] = Date.now(); emit({ type: 'badge', badge: b }); }
  }
}

export function award(xp: number, now: Date = new Date()) {
  const before = levelOf(data.xp);
  data.xp += xp;
  const after = levelOf(data.xp);
  for (let l = before + 1; l <= after; l++) emit({ type: 'level', level: l, title: titleOf(l), unlocks: unlocksAt(l) });
  checkBadges(now.getHours());
  changed();
}

export function count(key: CounterKey, n = 1, now: Date = new Date()) {
  data[key] += n;
  checkBadges(now.getHours());
  changed();
}

const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Call once per session: keeps the reading streak and gives a small daily bonus. */
export function touchDay(now: Date = new Date()) {
  const today = dayStr(now);
  if (data.lastDay === today) return;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  data.streak = data.lastDay === dayStr(y) ? data.streak + 1 : 1;
  data.bestStreak = Math.max(data.bestStreak, data.streak);
  data.lastDay = today;
  if (data.streak > 1) emit({ type: 'streak', days: data.streak });
  award(data.streak > 1 ? 10 + 2 * Math.min(data.streak, 10) : 5, now);
}

export function resetProgress() { data = blank(); if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } flush(); }
