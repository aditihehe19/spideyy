export interface ArxivId { base: string; version: string | null; full: string }

const NEW_ID = /^(\d{4}\.\d{4,5})(v\d+)?$/;
const OLD_ID = /^([a-z][a-z-]*)(?:\.([a-z]{2}))?\/(\d{7})(v\d+)?$/i;

/** Accepts arXiv URLs and bare IDs. Returns null when the input is not an arXiv reference. */
export function parseArxivId(input: string): ArxivId | null {
  let s = (input ?? '').trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\//i, '').replace(/^(?:www\.|export\.)/i, '');
  const m = s.match(/^arxiv\.org\/(?:abs|pdf|html)\/(.+)$/i);
  if (m) s = m[1];
  else if (/^arxiv:/i.test(s)) s = s.slice(6);
  else if (/^[^/]+\.[a-z]{2,}\//i.test(s) && !OLD_ID.test(s)) return null; // some other site
  s = s.split(/[?#]/)[0].replace(/\/+$/, '').replace(/\.pdf$/i, '');

  const n = s.match(NEW_ID);
  if (n) return make(n[1], n[2] ?? null);
  const o = s.match(OLD_ID);
  if (o) {
    const base = `${o[1].toLowerCase()}${o[2] ? '.' + o[2].toUpperCase() : ''}/${o[3]}`;
    return make(base, o[4] ?? null);
  }
  return null;
}

function make(base: string, version: string | null): ArxivId {
  return { base, version, full: base + (version ?? '') };
}

export const cacheKey = (id: string) => id.replace(/\//g, '_');
