import { describe, expect, it } from 'vitest';
import { parseLatexml } from '../src/arxiv/parse';

const HTML = `<html><body><article class="ltx_document">
<div class="ltx_abstract"><h6 class="ltx_title">Abstract</h6><p class="ltx_p">We propose a model with <math alttext="x^2"><semantics><msup><mi>x</mi><mn>2</mn></msup><annotation encoding="application/x-tex">x^2</annotation></semantics></math> and 28.4 BLEU<cite class="ltx_cite">[<a>13</a>, <a>2</a>]</cite>.</p></div>
<section class="ltx_section" id="S1"><h2 class="ltx_title ltx_title_section"><span class="ltx_tag ltx_tag_section">1 </span>Introduction</h2>
<div class="ltx_para"><p class="ltx_p">Hello <span class="ltx_text ltx_font_bold">bold</span> world<span class="ltx_note">FOOTNOTE</span>.</p></div>
<table class="ltx_equation ltx_eqn_table"><tbody><tr class="ltx_equation ltx_eqn_row"><td class="ltx_eqn_cell"><math alttext="a=b"><mi>a</mi><mo>=</mo><mi onclick="evil()">b</mi></math></td><td class="ltx_eqn_eqno">(1)</td></tr></tbody></table>
<figure class="ltx_figure">FIGURE</figure>
<section class="ltx_paragraph"><h6 class="ltx_title">Run in</h6><div class="ltx_para"><p class="ltx_p">Para text.</p></div></section>
<section class="ltx_subsection"><h3 class="ltx_title"><span class="ltx_tag">1.1 </span>Sub</h3><div class="ltx_para"><p class="ltx_p">Sub text.</p></div></section>
</section><section class="ltx_bibliography"><p class="ltx_p">BIBLIOGRAPHY</p></section></article></body></html>`;

describe('LaTeXML parser', () => {
  const r = parseLatexml(HTML);
  const all = JSON.stringify(r);
  it('reads the abstract with math and a citation', () => {
    const p = r.abstract[0];
    expect(p.kind).toBe('p');
    if (p.kind === 'p') {
      expect(p.inlines.some((i) => i.t === 'math' && i.tex === 'x^2')).toBe(true);
      expect(p.inlines.some((i) => i.t === 'cite' && i.v === '[13, 2]')).toBe(true);
    }
  });
  it('builds sections with numbers and levels', () => {
    expect(r.sections.map((s) => [s.number, s.heading, s.level])).toEqual([['1', 'Introduction', 1], ['1.1', 'Sub', 2]]);
  });
  it('drops figures, footnotes and the bibliography', () => {
    for (const bad of ['FIGURE', 'FOOTNOTE', 'BIBLIOGRAPHY']) expect(all).not.toContain(bad);
  });
  it('strips event handlers from MathML', () => {
    expect(all).not.toContain('onclick');
    expect(all).not.toContain('evil');
  });
  it('keeps run-in titles as a bold prefix and equations as blocks', () => {
    const blocks = r.sections[0].blocks;
    expect(blocks.some((b) => b.kind === 'eq' && b.tex === 'a=b')).toBe(true);
    const runIn = blocks.find((b) => b.kind === 'p' && b.inlines[0].t === 'text' && b.inlines[0].v.startsWith('Run in.'));
    expect(runIn).toBeTruthy();
  });
});
