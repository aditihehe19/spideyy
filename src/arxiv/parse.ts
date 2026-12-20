import { load, type CheerioAPI } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import type { Block, Inline, Section } from '../../shared/types';

export const PARSER_VERSION = 1;

// ---------- helpers ----------
const hasClass = (e: Element, c: string) => (e.attribs?.class ?? '').split(/\s+/).includes(c);
const anyClass = (e: Element, cs: string[]) => cs.some((c) => hasClass(e, c));
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();
const isEl = (n: AnyNode): n is Element => n.type === 'tag';

const DROP_CLASSES = [
  'ltx_figure', 'ltx_table', 'ltx_float', 'ltx_note', 'ltx_bibliography', 'ltx_ERROR', 'ltx_pagination',
  'ltx_listing', 'ltx_picture', 'ltx_graphics', 'ltx_authors', 'ltx_dates', 'ltx_page_logo', 'ltx_page_footer',
  'ltx_page_header', 'ltx_page_navbar', 'ltx_TOC', 'ltx_indexlist', 'ltx_bibblock', 'ltx_abstract', 'ltx_keywords',
  'ltx_classification', 'ltx_tabular', 'ltx_inline-block_error', 'ltx_footnote',
];
const DROP_TAGS = new Set(['script', 'style', 'nav', 'header', 'footer', 'svg', 'img', 'noscript', 'figure']);
const shouldDrop = (e: Element) => DROP_TAGS.has(e.name) || anyClass(e, DROP_CLASSES);

const SECTION_LEVEL: Record<string, 1 | 2 | 3> = {
  ltx_section: 1, ltx_appendix: 1, ltx_chapter: 1, ltx_subsection: 2, ltx_subsubsection: 3,
};
const sectionLevel = (e: Element) => {
  if (e.name !== 'section' && e.name !== 'div') return null;
  for (const k of Object.keys(SECTION_LEVEL)) if (hasClass(e, k)) return SECTION_LEVEL[k];
  return null;
};
const TITLED = ['ltx_paragraph', 'ltx_subparagraph', 'ltx_theorem', 'ltx_proof', 'ltx_remark'];

// ---------- MathML (allowlist) ----------
const M_TAGS = new Set([
  'math', 'mi', 'mn', 'mo', 'mrow', 'mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mover',
  'munderover', 'mtext', 'mspace', 'mstyle', 'mtable', 'mtr', 'mtd', 'mpadded', 'mphantom', 'menclose', 'mfenced', 'ms',
]);
const M_ATTRS = new Set([
  'mathvariant', 'displaystyle', 'scriptlevel', 'stretchy', 'fence', 'separator', 'lspace', 'rspace', 'mathsize',
  'accent', 'accentunder', 'columnalign', 'rowalign', 'linethickness', 'open', 'close', 'separators', 'form',
  'largeop', 'movablelimits', 'symmetric', 'minsize', 'maxsize', 'width', 'height', 'depth', 'columnspacing', 'rowspacing',
]);
const M_TOKENS = new Set(['mi', 'mn', 'mo', 'mtext', 'ms']);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SAFE_VAL = /^[\w.\-%# ,+]*$/;

function mathNode(n: AnyNode, inToken = false): string {
  if (n.type === 'text') {
    const d = (n as unknown as { data: string }).data;
    return inToken ? esc(d) : d.trim() ? esc(d) : '';
  }
  if (!isEl(n)) return '';
  const name = n.name.toLowerCase();
  if (name === 'annotation' || name === 'annotation-xml') return '';
  if (name === 'semantics') {
    const first = n.children.find((c) => isEl(c) && !/^annotation/i.test(c.name));
    return first ? mathNode(first) : '';
  }
  const tok = M_TOKENS.has(name);
  const inner = n.children.map((c) => mathNode(c, tok)).join('');
  if (!M_TAGS.has(name)) return inner;
  let attrs = '';
  for (const [k, v] of Object.entries(n.attribs ?? {})) {
    const key = k.toLowerCase();
    if (M_ATTRS.has(key) && SAFE_VAL.test(v)) attrs += ` ${key}="${v}"`;
  }
  return `<${name}${attrs}>${inner}</${name}>`;
}

function mathParts($: CheerioAPI, m: Element) {
  const inner = m.children.map((c) => mathNode(c)).join('');
  const tex = collapse($(m).find('annotation[encoding="application/x-tex"]').first().text() || m.attribs?.alttext || '');
  return { inner, tex };
}
const wrapMath = (inner: string) => `<math xmlns="http://www.w3.org/1998/Math/MathML">${inner}</math>`;

// ---------- inline runs ----------
type Flags = { b?: true; i?: true; s?: 'sup' | 'sub' };
const sameFlags = (a: Flags, b: Flags) => !!a.b === !!b.b && !!a.i === !!b.i && a.s === b.s;

function inlineRuns($: CheerioAPI, el: Element): Inline[] {
  const raw: Inline[] = [];
  const visit = (n: AnyNode, f: Flags) => {
    if (n.type === 'text') {
      const v = (n as unknown as { data: string }).data;
      if (v) raw.push({ t: 'text', v, ...f });
      return;
    }
    if (!isEl(n) || shouldDrop(n)) return;
    if (n.name === 'math') {
      const { inner, tex } = mathParts($, n);
      if (inner) raw.push({ t: 'math', mathml: wrapMath(inner), tex });
      return;
    }
    if (n.name === 'cite' || hasClass(n, 'ltx_cite')) {
      const v = collapse($(n).text());
      if (v) raw.push({ t: 'cite', v });
      return;
    }
    if (n.name === 'br') { raw.push({ t: 'text', v: ' ', ...f }); return; }
    const nf: Flags = { ...f };
    if (n.name === 'b' || n.name === 'strong' || hasClass(n, 'ltx_font_bold')) nf.b = true;
    if (n.name === 'i' || n.name === 'em' || hasClass(n, 'ltx_font_italic') || hasClass(n, 'ltx_emph')) nf.i = true;
    if (n.name === 'sup') nf.s = 'sup';
    if (n.name === 'sub') nf.s = 'sub';
    for (const c of n.children) visit(c, nf);
  };
  for (const c of el.children) visit(c, {});

  // normalize: collapse whitespace, merge equal-flag neighbours, trim edges
  const out: Inline[] = [];
  for (const r of raw) {
    if (r.t !== 'text') { out.push(r); continue; }
    let v = r.v.replace(/\s+/g, ' ');
    const prev = out[out.length - 1];
    if (prev && prev.t === 'text' && prev.v.endsWith(' ') && v.startsWith(' ')) v = v.slice(1);
    if (!v) continue;
    if (prev && prev.t === 'text' && sameFlags(prev, r)) prev.v += v;
    else out.push({ ...r, v });
  }
  const first = out[0];
  if (first && first.t === 'text') first.v = first.v.trimStart();
  const last = out[out.length - 1];
  if (last && last.t === 'text') last.v = last.v.trimEnd();
  return out.filter((r) => r.t !== 'text' || r.v.length > 0);
}

// ---------- blocks ----------
interface State { prefix: string | null }

function titleOf($: CheerioAPI, e: Element): string {
  const t = e.children.find((c): c is Element => isEl(c) && hasClass(c, 'ltx_title'));
  if (!t) return '';
  const s = collapse($(t).text());
  return s && !/[.:;?!]$/.test(s) ? s + '.' : s;
}

const isEquation = (e: Element) =>
  (e.name === 'table' || e.name === 'div') && anyClass(e, ['ltx_equation', 'ltx_equationgroup', 'ltx_eqn_table']);

function pushEquations($: CheerioAPI, e: Element, out: Block[]) {
  let rows = $(e).find('tr.ltx_eqn_row, tr.ltx_equation').toArray();
  if (!rows.length) rows = $(e).find('tr').toArray();
  if (!rows.length) rows = [e];
  for (const row of rows) {
    const maths = $(row).find('math').toArray().filter((m) => !$(m).closest('td.ltx_eqn_eqno').length);
    if (!maths.length) continue;
    const parts = maths.map((m) => mathParts($, m)).filter((p) => p.inner);
    if (!parts.length) continue;
    const inner = parts.length === 1 ? parts[0].inner : `<mrow>${parts.map((p) => `<mrow>${p.inner}</mrow>`).join('')}</mrow>`;
    out.push({ kind: 'eq', mathml: wrapMath(inner), tex: parts.map((p) => p.tex).join(' ').trim() });
  }
}

function walkBlocks($: CheerioAPI, el: Element, out: Block[], st: State) {
  for (const c of el.children) {
    if (!isEl(c) || shouldDrop(c) || sectionLevel(c) || hasClass(c, 'ltx_title')) continue;
    if (anyClass(c, TITLED)) {
      const t = titleOf($, c);
      if (t) st.prefix = t;
      walkBlocks($, c, out, st);
      continue;
    }
    if (c.name === 'p' && hasClass(c, 'ltx_p')) {
      const inl = inlineRuns($, c);
      if (st.prefix) { inl.unshift({ t: 'text', v: st.prefix + ' ', b: true }); st.prefix = null; }
      if (inl.length) out.push({ kind: 'p', inlines: inl });
      continue;
    }
    if (isEquation(c)) { pushEquations($, c, out); continue; }
    if (c.name === 'ul' || c.name === 'ol') {
      for (const li of c.children.filter(isEl).filter((x) => x.name === 'li')) {
        const tag = collapse($(li).find('.ltx_tag_item').first().text()) || '•';
        st.prefix = tag;
        walkBlocks($, li, out, st);
        st.prefix = null;
      }
      continue;
    }
    walkBlocks($, c, out, st);
  }
}

// ---------- sections ----------
function readSection($: CheerioAPI, e: Element, level: 1 | 2 | 3, out: Section[]) {
  const t = e.children.find((c): c is Element => isEl(c) && /^h[1-6]$/.test(c.name) && hasClass(c, 'ltx_title'));
  let number: string | null = null;
  let heading = '';
  if (t) {
    number = collapse($(t).find('.ltx_tag').first().text()).replace(/\.$/, '') || null;
    const clone = $(t).clone();
    clone.find('.ltx_tag').remove();
    heading = collapse(clone.text());
  }
  const sec: Section = { id: e.attribs?.id ?? `s${out.length}`, number, heading, level, blocks: [] };
  out.push(sec);
  walkBlocks($, e, sec.blocks, { prefix: null });
  for (const c of e.children) {
    if (!isEl(c)) continue;
    const l = sectionLevel(c);
    if (l) readSection($, c, (l === 1 ? Math.min(level + 1, 3) : l) as 1 | 2 | 3, out);
  }
}

export interface Parsed { notices: Block[]; abstract: Block[]; sections: Section[] }

export function parseLatexml(html: string): Parsed {
  const $ = load(html);
  const root =
    ($('article.ltx_document').first().get(0) as Element | undefined) ??
    ($('.ltx_page_content').first().get(0) as Element | undefined) ??
    ($('body').first().get(0) as Element);
  const notices: Block[] = [];
  const abstract: Block[] = [];
  const sections: Section[] = [];
  if (!root) return { notices, abstract, sections };

  const abs = $('.ltx_abstract').first().get(0) as Element | undefined;
  if (abs) walkBlocks($, abs, abstract, { prefix: null });
  walkBlocks($, root, notices, { prefix: null });
  for (const c of root.children) {
    if (!isEl(c)) continue;
    const l = sectionLevel(c);
    if (l) readSection($, c, l, sections);
  }
  return { notices, abstract, sections };
}
