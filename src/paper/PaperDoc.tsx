import { memo, useMemo, type ReactNode } from 'react';
import type { Block, Inline, Paper } from '../../shared/types';

interface Ctx { w: number; b: number }
type Item = { k: 'w'; v: string; f: string } | { k: 'c'; v: string } | { k: 'm'; html: string };

/** Every word is its own span (numbered across the paper). Words glued to math or citations never break apart. */
function renderInlines(inl: Inline[], ctx: Ctx): ReactNode[] {
  const groups: Item[][] = [];
  let cur: Item[] = [];
  const close = () => { if (cur.length) groups.push(cur); cur = []; };
  for (const r of inl) {
    if (r.t === 'text') {
      const f = (r.b ? ' fb' : '') + (r.i ? ' fi' : '') + (r.s === 'sup' ? ' fsup' : r.s === 'sub' ? ' fsub' : '');
      for (const part of r.v.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) close(); else cur.push({ k: 'w', v: part, f });
      }
    } else if (r.t === 'cite') cur.push({ k: 'c', v: r.v });
    else cur.push({ k: 'm', html: r.mathml });
  }
  close();
  const node = (it: Item, i: number) =>
    it.k === 'w' ? <span key={i} className={'w' + it.f} data-i={ctx.w++}>{it.v}</span>
    : it.k === 'c' ? <span key={i} className="w cite" data-i={ctx.w++}>{it.v}</span>
    : <span key={i} className="im" dangerouslySetInnerHTML={{ __html: it.html }} />;
  const out: ReactNode[] = [];
  groups.forEach((g, gi) => {
    if (gi) out.push(' ');
    out.push(g.length > 1 ? <span key={'g' + gi} className="nb">{g.map(node)}</span> : node(g[0], gi));
  });
  return out;
}

function renderBlock(b: Block, ctx: Ctx, key: string): ReactNode {
  if (b.kind === 'p') return <p key={key} data-b={ctx.b++} data-k="p">{renderInlines(b.inlines, ctx)}</p>;
  const html = b.mathml.replace('<math ', '<math display="block" ');
  return <div key={key} className="eq" data-b={ctx.b++} data-k="eq" dangerouslySetInnerHTML={{ __html: html }} />;
}

const SOURCE: Record<Paper['source'], string> = { 'arxiv-html': 'arXiv HTML', ar5iv: 'ar5iv', 'abstract-only': 'arXiv abstract', file: 'your file' };

function Doc({ paper }: { paper: Paper }) {
  const body = useMemo(() => {
    const ctx: Ctx = { w: 0, b: 0 };
    const authors = paper.authors.length ? (
      <div className="authors" data-b={ctx.b++} data-k="p">{renderInlines([{ t: 'text', v: paper.authors.join(', ') }], ctx)}</div>
    ) : null;
    const notices = paper.notices.map((b, i) => renderBlock(b, ctx, 'n' + i));
    const abstract = paper.abstract.map((b, i) => renderBlock(b, ctx, 'a' + i));
    const sections = paper.sections.map((s) => (
      <section key={s.id} className={'sec lv' + s.level}>
        <h2><span className="chip">{s.number ? s.number + '  ' : ''}{s.heading}</span></h2>
        {s.blocks.map((b, i) => renderBlock(b, ctx, s.id + i))}
      </section>
    ));
    return { authors, notices, abstract, sections };
  }, [paper]);

  return (
    <>
      <h1 className="title">{paper.title}</h1>
      {body.authors}
      {paper.absUrl && <div className="idline">arXiv:{paper.id}{paper.published && <> · <span className="date">{paper.published}</span></>}</div>}
      {body.notices.length > 0 && <div className="notices">{body.notices}</div>}
      {body.abstract.length > 0 && (
        <section className="sec abstract">
          {paper.source !== 'file' && <h2><span className="chip">Abstract</span></h2>}
          {body.abstract}
        </section>
      )}
      {paper.source === 'abstract-only' && <p className="note">Full text is not available as HTML for this paper, so only the abstract is shown.</p>}
      {body.sections}
      {paper.source !== 'file' && <footer className="foot">
        <div><a href={paper.absUrl} target="_blank" rel="noreferrer">{paper.absUrl}</a></div>
        <div>Text from {SOURCE[paper.source]}</div>
        {paper.license && <div>License: {paper.license.url ? <a href={paper.license.url} target="_blank" rel="noreferrer">{paper.license.name}</a> : paper.license.name}</div>}
      </footer>}
    </>
  );
}
export default memo(Doc);
