import { load } from 'cheerio';
import type { Block, Paper } from '../../shared/types';
import { cacheKey, type ArxivId } from '../../shared/arxiv';
import { PARSER_VERSION, parseLatexml } from './parse';

export class LoadError extends Error {
  constructor(public code: 'not_found' | 'arxiv_down' | 'blocked' | 'unsupported' | 'internal', message: string) { super(message); }
}

const TIMEOUT = 20_000;
async function http(url: string) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow' });
    return { status: res.status, url: res.url, text: await res.text() };
  } finally { clearTimeout(timer); }
}
const tryHttp = async (url: string) => { try { return await http(url); } catch { return null; } };

// arXiv asks for >= 3 s between API calls
let chain: Promise<unknown> = Promise.resolve();
let lastApi = 0;
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = lastApi + 3000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastApi = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

function licenseName(url: string): string {
  const cc = url.match(/creativecommons\.org\/licenses\/([a-z-]+)\/(\d\.\d)/i);
  if (cc) return `CC ${cc[1].toUpperCase()} ${cc[2]}`;
  if (/creativecommons\.org\/publicdomain\/zero/i.test(url)) return 'CC0 1.0';
  if (/nonexclusive-distrib/i.test(url)) return 'arXiv.org perpetual, non-exclusive license';
  if (/arxiv\.org\/licenses/i.test(url)) return 'arXiv license';
  return url;
}
function licenseFrom(html: string, sel: string): Paper['license'] {
  const $ = load(html);
  const a = $(sel).find('a').first();
  const href = a.attr('href') ?? $(sel).attr('href') ?? null;
  return href ? { name: licenseName(href), url: href.startsWith('http') ? href : null } : null;
}
const isLatexml = (h: string) => h.includes('ltx_document') && h.includes('ltx_title');
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export async function loadArxiv(id: ArxivId): Promise<Paper> {
  const key = 'spidey:paper:' + cacheKey(id.full);
  try {
    const cached = JSON.parse(localStorage.getItem(key) ?? 'null') as Paper | null;
    if (cached && (cached.parserVersion ?? 0) >= PARSER_VERSION) return cached;
  } catch { /* ignore */ }

  let atom;
  try { atom = await throttled(() => http(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id.full)}`)); }
  catch (e) {
    if (e instanceof TypeError) throw new LoadError('blocked', 'The browser blocked the request to arXiv. Check that Spidey is running as an extension.');
    throw new LoadError('arxiv_down', 'arXiv did not answer in time. Try again in a moment.');
  }
  if (atom.status >= 500 || atom.status === 429) throw new LoadError('arxiv_down', 'arXiv is not available right now. Try again in a moment.');
  const xml = new DOMParser().parseFromString(atom.text, 'application/xml');
  const entry = xml.getElementsByTagName('entry')[0];
  if (atom.status >= 400 || !entry || /api\/errors/.test(entry.getElementsByTagName('id')[0]?.textContent ?? '') || clean(entry.getElementsByTagName('title')[0]?.textContent) === 'Error')
    throw new LoadError('not_found', `arXiv has no paper with the ID ${id.full}.`);

  let html: string | null = null;
  let source: Paper['source'] = 'abstract-only';
  let license: Paper['license'] = null;
  const a = await tryHttp(`https://arxiv.org/html/${id.full}`);
  if (a && a.status === 200 && !/\/abs\//.test(a.url) && isLatexml(a.text)) { html = a.text; source = 'arxiv-html'; license = licenseFrom(a.text, '#license-tr'); }
  else {
    const b = await tryHttp(`https://ar5iv.labs.arxiv.org/html/${id.full}`);
    if (b && b.status === 200 && !/\/abs\//.test(b.url) && isLatexml(b.text)) { html = b.text; source = 'ar5iv'; }
  }
  if (!license) {
    const abs = await tryHttp(`https://arxiv.org/abs/${id.full}`);
    if (abs && abs.status === 200) license = licenseFrom(abs.text, '.abs-license');
  }

  const apiAbstract: Block[] = clean(entry.getElementsByTagName('summary')[0]?.textContent ? entry.getElementsByTagName('summary')[0].textContent!.trim().replace(/\n\s*\n/g, '\u0000') : '')
    .split('\u0000').map(clean).filter(Boolean).map((v) => ({ kind: 'p', inlines: [{ t: 'text', v }] }) as Block);
  const parsed = html ? parseLatexml(html) : { notices: [], abstract: [], sections: [] };
  const paper: Paper = {
    id: id.base,
    title: clean(entry.getElementsByTagName('title')[0]?.textContent),
    authors: Array.from(entry.getElementsByTagName('author')).map((n) => clean(n.getElementsByTagName('name')[0]?.textContent)),
    published: clean(entry.getElementsByTagName('published')[0]?.textContent).slice(0, 10) || null,
    absUrl: `https://arxiv.org/abs/${id.base}`,
    license, source: html ? source : 'abstract-only',
    notices: parsed.notices, abstract: parsed.abstract.length ? parsed.abstract : apiAbstract, sections: parsed.sections,
    parserVersion: PARSER_VERSION,
  };
  try { localStorage.setItem(key, JSON.stringify(paper)); } catch { /* quota: skip caching */ }
  return paper;
}
