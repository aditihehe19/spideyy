import fs from 'node:fs/promises';
import path from 'node:path';
import { load } from 'cheerio';
import type { Paper, Block } from '../shared/types';
import { cacheKey, type ArxivId } from '../shared/arxiv';
import { ApiError } from './errors';
import { PARSER_VERSION, parseLatexml } from './parse';

const CACHE = path.resolve(process.cwd(), 'cache');
const RAW = path.join(CACHE, 'raw');
const UA = 'PaperCrawler/1.0 (local hobby app; reads arXiv HTML)';
const TIMEOUT = 20_000;

interface Meta { source: Paper['source']; license: Paper['license'] }
interface Raw { atom: string; html: string | null; meta: Meta }

// ---------- http ----------
async function http(url: string) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctl.signal, redirect: 'follow' });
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

// ---------- license ----------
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
  const href = a.attr('href') ?? ($(sel).attr('href') ?? null);
  if (!href) return null;
  return { name: licenseName(href), url: href.startsWith('http') ? href : null };
}

// ---------- raw fetch ----------
const isLatexml = (h: string) => h.includes('ltx_document') && h.includes('ltx_title');

async function fetchRaw(id: ArxivId): Promise<Raw> {
  let atomRes;
  try {
    atomRes = await throttled(() => http(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id.full)}`));
  } catch {
    throw new ApiError('arxiv_down', 502, 'arXiv did not answer in time. Try again in a moment.');
  }
  if (atomRes.status >= 500 || atomRes.status === 429) throw new ApiError('arxiv_down', 502, 'arXiv is not available right now. Try again in a moment.');
  const $ = load(atomRes.text, { xmlMode: true });
  const entry = $('entry').first();
  if (atomRes.status >= 400 || !entry.length || /api\/errors/.test(entry.find('id').first().text()) || entry.find('title').first().text().trim() === 'Error')
    throw new ApiError('not_found', 404, `arXiv has no paper with the ID ${id.full}.`);

  let html: string | null = null;
  let source: Paper['source'] = 'abstract-only';
  let license: Paper['license'] = null;
  const a = await tryHttp(`https://arxiv.org/html/${id.full}`);
  if (a && a.status === 200 && !/\/abs\//.test(a.url) && isLatexml(a.text)) {
    html = a.text; source = 'arxiv-html';
    license = licenseFrom(a.text, '#license-tr');
  } else {
    const b = await tryHttp(`https://ar5iv.labs.arxiv.org/html/${id.full}`);
    if (b && b.status === 200 && !/\/abs\//.test(b.url) && isLatexml(b.text)) { html = b.text; source = 'ar5iv'; }
  }
  if (!license) {
    const abs = await tryHttp(`https://arxiv.org/abs/${id.full}`);
    if (abs && abs.status === 200) license = licenseFrom(abs.text, '.abs-license');
  }
  const raw: Raw = { atom: atomRes.text, html, meta: { source, license } };
  const key = cacheKey(id.full);
  await fs.mkdir(RAW, { recursive: true });
  await fs.writeFile(path.join(RAW, `${key}.atom.xml`), raw.atom);
  if (html) await fs.writeFile(path.join(RAW, `${key}.html`), html);
  await fs.writeFile(path.join(RAW, `${key}.meta.json`), JSON.stringify(raw.meta));
  return raw;
}

async function readRaw(key: string): Promise<Raw | null> {
  try {
    const atom = await fs.readFile(path.join(RAW, `${key}.atom.xml`), 'utf8');
    const meta = JSON.parse(await fs.readFile(path.join(RAW, `${key}.meta.json`), 'utf8')) as Meta;
    const html = await fs.readFile(path.join(RAW, `${key}.html`), 'utf8').catch(() => null);
    return { atom, html, meta };
  } catch { return null; }
}

// ---------- build ----------
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function buildPaper(id: ArxivId, raw: Raw): Paper {
  const $ = load(raw.atom, { xmlMode: true });
  const e = $('entry').first();
  const apiAbstract: Block[] = e.find('summary').first().text().trim().split(/\n\s*\n/)
    .map(clean).filter(Boolean).map((v) => ({ kind: 'p', inlines: [{ t: 'text', v }] }) as Block);
  const parsed = raw.html ? parseLatexml(raw.html) : { notices: [], abstract: [], sections: [] };
  return {
    id: id.base,
    title: clean(e.find('title').first().text()),
    authors: e.find('author > name').toArray().map((n) => clean($(n).text())),
    published: e.find('published').first().text().slice(0, 10) || null,
    absUrl: `https://arxiv.org/abs/${id.base}`,
    license: raw.meta.license,
    source: raw.html ? raw.meta.source : 'abstract-only',
    notices: parsed.notices,
    abstract: parsed.abstract.length ? parsed.abstract : apiAbstract,
    sections: parsed.sections,
    parserVersion: PARSER_VERSION,
  };
}

// ---------- public ----------
const inflight = new Map<string, Promise<Paper>>();

export function loadPaper(id: ArxivId, opts: { refresh?: boolean } = {}): Promise<Paper> {
  const key = cacheKey(id.full);
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = (async () => {
    await fs.mkdir(CACHE, { recursive: true });
    const file = path.join(CACHE, `${key}.json`);
    if (opts.refresh) {
      await Promise.all([file, ...['atom.xml', 'html', 'meta.json'].map((x) => path.join(RAW, `${key}.${x}`))].map((f) => fs.rm(f, { force: true })));
    } else {
      try {
        const cached = JSON.parse(await fs.readFile(file, 'utf8')) as Paper;
        if ((cached.parserVersion ?? 0) >= PARSER_VERSION) return cached;
      } catch { /* no cache */ }
    }
    const raw = (await readRaw(key)) ?? (await fetchRaw(id));
    const paper = buildPaper(id, raw);
    await fs.writeFile(file, JSON.stringify(paper));
    return paper;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
