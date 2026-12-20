import type { Block, Inline } from './types';
export const inlineText = (inl: Inline[]) =>
  inl.map((r) => (r.t === 'math' ? `$${r.tex}$` : r.v)).join('');
export const blockText = (b: Block) => (b.kind === 'p' ? inlineText(b.inlines) : `[eq] ${b.tex}`);
