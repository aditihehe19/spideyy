export type SkinId = 'classic' | 'ruby' | 'jumper' | 'neon' | 'golden' | 'ghost';
export type AccessoryId = 'none' | 'shades' | 'bowtie' | 'partyhat' | 'crown';

export interface SkinDef {
  id: SkinId; name: string; level: number;
  leg: string; legW: number; knee: string; web: string;
  body: [string, string, string]; head: string;
  /** strength of the glossy highlight, 0..1 */
  hi: number;
  glow?: string; alpha: number; outline?: string;
  eyes: 'none' | 'jumper' | 'beady';
  mark?: 'hourglass' | 'stripes';
  /** colour shown in the picker */
  chip: string;
}
export interface AccessoryDef { id: AccessoryId; name: string; level: number }

export const SKINS: SkinDef[] = [
  { id: 'classic', name: 'Classic', level: 1, leg: '#5b5b5b', legW: 1.5, knee: '#606060', web: 'rgba(32,178,170,0.36)', body: ['#2a2a2c', '#0e0e0f', '#050505'], head: '#141415', hi: 1, alpha: 1, eyes: 'none', chip: '#141415' },
  { id: 'ruby', name: 'Widow', level: 2, leg: '#5a2626', legW: 1.6, knee: '#7a2e2e', web: 'rgba(194,31,29,0.34)', body: ['#3a1212', '#1a0707', '#080202'], head: '#1c0a0a', hi: 1, alpha: 1, eyes: 'none', mark: 'hourglass', chip: '#c21f1d' },
  { id: 'jumper', name: 'Jumpy', level: 3, leg: '#6b4a32', legW: 1.7, knee: '#7e5a40', web: 'rgba(214,176,120,0.4)', body: ['#6a5037', '#3a2a1c', '#21170f'], head: '#33241a', hi: 0.7, alpha: 1, eyes: 'jumper', mark: 'stripes', chip: '#8a6a48' },
  { id: 'neon', name: 'Neon', level: 4, leg: '#19e6f2', legW: 1.5, knee: '#8bf6ff', web: 'rgba(255,60,200,0.55)', body: ['#1c2748', '#0a0f22', '#04060f'], head: '#0a1028', hi: 0.9, glow: '#19e6f2', alpha: 1, eyes: 'beady', chip: '#19e6f2' },
  { id: 'golden', name: 'Golden', level: 6, leg: '#b8860b', legW: 1.7, knee: '#d4a017', web: 'rgba(255,200,40,0.5)', body: ['#fff1a8', '#e0b020', '#8a5a00'], head: '#c8960c', hi: 1, glow: 'rgba(255,200,40,0.6)', alpha: 1, eyes: 'none', chip: '#f2c230' },
  { id: 'ghost', name: 'Ghost', level: 8, leg: '#a9b2de', legW: 1.7, knee: '#c9d0f2', web: 'rgba(120,132,200,0.55)', body: ['#ffffff', '#e8ecf8', '#c9d0ea'], head: '#f4f6ff', hi: 0.5, alpha: 0.92, outline: '#8c93b0', eyes: 'beady', chip: '#dfe4f8' },
];

export const ACCESSORIES: AccessoryDef[] = [
  { id: 'none', name: 'None', level: 1 },
  { id: 'shades', name: 'Shades', level: 2 },
  { id: 'bowtie', name: 'Bow tie', level: 3 },
  { id: 'partyhat', name: 'Party hat', level: 4 },
  { id: 'crown', name: 'Crown', level: 7 },
];

export const skinById = (id: string): SkinDef => SKINS.find((s) => s.id === id) ?? SKINS[0];

/** `?unlock=1` in the URL (or localStorage spidey:unlock=1) previews every unlockable. */
export function unlockAll(): boolean {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('unlock') === '1') return true;
    if (typeof localStorage !== 'undefined' && localStorage.getItem('spidey:unlock') === '1') return true;
  } catch { /* ignore */ }
  return false;
}
export const isUnlocked = (level: number, item: { level: number }) => unlockAll() || level >= item.level;
