import type { Block, Paper, Section } from '../../shared/types';

/** Plain text / Markdown -> the same Paper shape the arXiv reader renders. */
export function textToPaper(name: string, text: string, id: string): Paper {
  const sections: Section[] = [];
  const intro: Block[] = [];
  let cur: Section | null = null;
  let buf: string[] = [];
  const flush = () => {
    const v = buf.join(' ').replace(/\s+/g, ' ').trim();
    buf = [];
    if (!v) return;
    const plain = v.replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(\*|_)(.+?)\1/g, '$2').replace(/`([^`]+)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
    const blk: Block = { kind: 'p', inlines: [{ t: 'text', v: plain }] };
    (cur ? cur.blocks : intro).push(blk);
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      flush();
      cur = { id: 's' + sections.length, number: null, heading: h[2], level: Math.min(h[1].length, 3) as 1 | 2 | 3, blocks: [] };
      sections.push(cur);
    } else if (!line.trim()) flush();
    else buf.push(line.replace(/^\s*[-*+]\s+/, '• '));
  }
  flush();
  const title = name.replace(/\.[^.]+$/, '');
  return { id, title, authors: [], published: null, absUrl: '', license: null, source: 'file', notices: [], abstract: intro, sections, parserVersion: 1 };
}
