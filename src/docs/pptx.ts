import JSZip from 'jszip';
import type { DocController } from './types';

const XML = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const kids = (el: Element | null | undefined, name: string) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] as Element | undefined;
const desc = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS('*', name));
const num = (v: string | null | undefined, d = 0) => (v == null || v === '' || isNaN(+v) ? d : +v);

const dirname = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
function resolve(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dirname(base) + target).split('/');
  const out: string[] = [];
  for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
  return out.join('/');
}

// ---------- colour ----------
const hex2rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function lumAdjust(hex: string, mod: number, off: number) {
  let [r, g, b] = hex2rgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0, l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  }
  l = Math.min(1, Math.max(0, l * mod + off));
  const f = (p: number, q: number, t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (s === 0) r = g = b = l; else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); }
  return '#' + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

interface Theme { colors: Record<string, string>; clrMap: Record<string, string> }
function colorOf(fill: Element | null | undefined, th: Theme): string | null {
  const c = fill && (kid(fill, 'srgbClr') ?? kid(fill, 'schemeClr') ?? kid(fill, 'sysClr') ?? kid(fill, 'prstClr'));
  if (!c) return null;
  let hex: string | null = null;
  if (c.localName === 'srgbClr') hex = '#' + c.getAttribute('val');
  else if (c.localName === 'sysClr') hex = '#' + (c.getAttribute('lastClr') ?? '000000');
  else if (c.localName === 'prstClr') hex = c.getAttribute('val') === 'white' ? '#ffffff' : '#000000';
  else {
    const v = c.getAttribute('val') ?? '';
    if (v === 'phClr') return null;
    hex = th.colors[th.clrMap[v] ?? v] ?? null;
  }
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const mod = kid(c, 'lumMod'), off = kid(c, 'lumOff');
  if (mod || off) hex = lumAdjust(hex, num(mod?.getAttribute('val'), 100000) / 100000, num(off?.getAttribute('val'), 0) / 100000);
  return hex;
}
const fillColor = (spPr: Element | null | undefined, th: Theme) => { const f = kid(spPr, 'solidFill'); return f ? colorOf(f, th) : null; };

// ---------- placeholders and inheritance ----------
interface Ph { type: string; idx: string | null }
function phOf(sp: Element): Ph | null {
  const ph = desc(sp, 'ph')[0];
  if (!ph) return null;
  let type = ph.getAttribute('type') ?? 'body';
  if (type === 'ctrTitle') type = 'title';
  if (type === 'subTitle') type = 'body';
  return { type, idx: ph.getAttribute('idx') };
}
function findPh(tree: Document | null, ph: Ph): Element | null {
  if (!tree) return null;
  const sps = desc(tree, 'sp');
  return sps.find((s) => { const p = phOf(s); return p && ph.idx !== null && p.idx === ph.idx && (p.type === ph.type || true); })
    ?? sps.find((s) => phOf(s)?.type === ph.type) ?? null;
}
const xfrmOf = (sp: Element | null) => {
  const x = sp && desc(sp, 'xfrm')[0];
  const off = kid(x, 'off'), ext = kid(x, 'ext');
  if (!x || !off || !ext) return null;
  return { x: num(off.getAttribute('x')), y: num(off.getAttribute('y')), w: num(ext.getAttribute('cx')), h: num(ext.getAttribute('cy')), rot: num(x.getAttribute('rot')) / 60000 };
};

export async function mountPptx(container: HTMLElement, data: ArrayBuffer, name: string): Promise<DocController> {
  const zip = await JSZip.loadAsync(data);
  const text = async (p: string) => (await zip.file(p)?.async('string')) ?? null;
  const xml = async (p: string) => { const t = await text(p); return t ? XML(t) : null; };
  const relsOf = async (p: string) => {
    const d = await xml(dirname(p) + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels');
    const m = new Map<string, { type: string; target: string }>();
    if (d) for (const r of desc(d, 'Relationship')) m.set(r.getAttribute('Id')!, { type: r.getAttribute('Type') ?? '', target: resolve(p, r.getAttribute('Target') ?? '') });
    return m;
  };

  const pres = await xml('ppt/presentation.xml');
  if (!pres) throw new Error('This does not look like a .pptx file (ppt/presentation.xml is missing).');
  const sz = desc(pres, 'sldSz')[0];
  const CX = num(sz?.getAttribute('cx'), 9144000), CY = num(sz?.getAttribute('cy'), 6858000);
  const presRels = await relsOf('ppt/presentation.xml');
  const slidePaths = desc(pres, 'sldId').map((s) => presRels.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? '')?.target).filter(Boolean) as string[];

  const themePath = [...presRels.values()].find((r) => /theme$/.test(r.type))?.target ?? 'ppt/theme/theme1.xml';
  const themeDoc = await xml(themePath);
  const colors: Record<string, string> = {};
  const cs = themeDoc && desc(themeDoc, 'clrScheme')[0];
  if (cs) for (const c of Array.from(cs.children)) { const v = kid(c, 'srgbClr')?.getAttribute('val') ?? kid(c, 'sysClr')?.getAttribute('lastClr'); if (v) colors[c.localName] = '#' + v; }
  const baseMap: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };

  const urls: string[] = [];
  const dead = { v: false };
  const ctl: DocController = {
    title: name.replace(/\.pptx$/i, ''), onWords: null, hasText: () => wordCount > 0,
    dispose() { dead.v = true; urls.forEach((u) => URL.revokeObjectURL(u)); },
  };
  let wordCount = 0, blockCount = 0;
  container.replaceChildren();
  const cqw = (emu: number) => `${((emu / CX) * 100).toFixed(4)}cqw`;
  const mime = (p: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' } as Record<string, string>)[p.split('.').pop()!.toLowerCase()] ?? null;

  let slideNo = 0;
  for (const sp of slidePaths) {
    const slideDoc = await xml(sp);
    if (!slideDoc) continue;
    const rels = await relsOf(sp);
    const layoutPath = [...rels.values()].find((r) => /slideLayout$/.test(r.type))?.target;
    const layoutDoc = layoutPath ? await xml(layoutPath) : null;
    const lrels = layoutPath ? await relsOf(layoutPath) : new Map();
    const masterPath = [...lrels.values()].find((r) => /slideMaster$/.test(r.type))?.target;
    const masterDoc = masterPath ? await xml(masterPath) : null;
    const clrMap: Record<string, string> = { ...baseMap };
    const cm = masterDoc && desc(masterDoc, 'clrMap')[0];
    if (cm) for (const a of Array.from(cm.attributes)) clrMap[a.name] = a.value;
    const th: Theme = { colors, clrMap };

    const slide = document.createElement('section');
    slide.className = 'slide';
    slide.style.aspectRatio = `${CX} / ${CY}`;
    slideNo++;
    // background: slide -> layout -> master
    let bg: string | null = null;
    for (const d of [slideDoc, layoutDoc, masterDoc]) {
      const bgPr = d && desc(d, 'bgPr')[0];
      bg = bgPr ? colorOf(kid(bgPr, 'solidFill'), th) : null;
      if (!bg && d) { const ref = desc(d, 'bgRef')[0]; if (ref) bg = colorOf(ref, th); }
      if (bg) break;
    }
    slide.style.background = bg ?? '#ffffff';
    const label = document.createElement('div');
    label.className = 'slide-no'; label.textContent = `Slide ${slideNo}`;

    const styleFor = (p: Ph | null, sp: Element) => {
      const chain: (Element | null | undefined)[] = [kid(kid(sp, 'txBody'), 'lstStyle')];
      if (p) {
        const lp = findPh(layoutDoc, p), mp = findPh(masterDoc, p);
        chain.push(kid(kid(lp, 'txBody'), 'lstStyle'), kid(kid(mp, 'txBody'), 'lstStyle'));
        const ts = masterDoc && desc(masterDoc, 'txStyles')[0];
        chain.push(kid(ts, p.type === 'title' ? 'titleStyle' : p.type === 'body' ? 'bodyStyle' : 'otherStyle'));
      } else {
        const ts = masterDoc && desc(masterDoc, 'txStyles')[0];
        chain.push(kid(ts, 'otherStyle'));
      }
      return chain.filter(Boolean) as Element[];
    };

    async function addPic(pic: Element, tf: Tf) {
      const embed = desc(pic, 'blip')[0]?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
      const target = embed ? rels.get(embed)?.target : null;
      const m = target ? mime(target) : null;
      const xf = xfrmOf(pic);
      if (!target || !m || !xf) return;
      const buf = await zip.file(target)?.async('uint8array');
      if (!buf) return;
      const url = URL.createObjectURL(new Blob([buf as BlobPart], { type: m }));
      urls.push(url);
      const img = document.createElement('img');
      img.src = url; img.alt = ''; img.className = 'sl-box';
      place(img, xf, tf);
      slide.appendChild(img);
    }

    type Tf = { ox: number; oy: number; sx: number; sy: number };
    function place(el: HTMLElement, xf: { x: number; y: number; w: number; h: number; rot: number }, tf: Tf) {
      const x = tf.ox + xf.x * tf.sx, y = tf.oy + xf.y * tf.sy, w = xf.w * tf.sx, h = xf.h * tf.sy;
      el.style.left = `${((x / CX) * 100).toFixed(3)}%`; el.style.top = `${((y / CY) * 100).toFixed(3)}%`;
      el.style.width = `${((w / CX) * 100).toFixed(3)}%`; el.style.height = `${((h / CY) * 100).toFixed(3)}%`;
      if (xf.rot) el.style.transform = `rotate(${xf.rot}deg)`;
    }

    /** Build paragraphs (with word spans) from a txBody into `host`. */
    function fillText(host: HTMLElement, body: Element, chain: Element[], fontScale: number) {
      for (const p of kids(body, 'p')) {
        const pPr = kid(p, 'pPr');
        const lvl = num(pPr?.getAttribute('lvl'));
        const levels = [pPr, ...chain.map((c) => kid(c, `lvl${lvl + 1}pPr`))].filter(Boolean) as Element[];
        const attr = (n: string) => levels.map((l) => l.getAttribute(n)).find((v) => v != null);
        const child = (n: string) => levels.map((l) => kid(l, n)).find(Boolean);
        const para = document.createElement('div');
        para.className = 'pp';
        const algn = attr('algn');
        para.style.textAlign = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
        const marL = num(attr('marL')), indent = num(attr('indent'));
        const ln = child('lnSpc')?.firstElementChild;
        para.style.lineHeight = ln?.localName === 'spcPct' ? String((num(ln.getAttribute('val'), 100000) / 100000) * 1.2) : '1.2';
        const sb = child('spcBef')?.firstElementChild;
        if (sb?.localName === 'spcPts') para.style.marginTop = cqw(num(sb.getAttribute('val')) * 127);
        else if (sb?.localName === 'spcPct') para.style.marginTop = `${(num(sb.getAttribute('val')) / 100000) * 0.3}em`;
        let bullet = '';
        if (!child('buNone')) { const bc = child('buChar'); if (bc) bullet = bc.getAttribute('char') ?? '•'; else if (child('buAutoNum')) bullet = '•'; }
        if (marL || bullet) { para.style.paddingLeft = cqw(Math.max(marL, 0)); para.style.textIndent = cqw(indent); }
        const runStyle = (rPr: Element | null | undefined) => {
          const defs = [rPr, ...levels.map((l) => kid(l, 'defRPr'))].filter(Boolean) as Element[];
          const a = (n: string) => defs.map((d) => d.getAttribute(n)).find((v) => v != null);
          const s: string[] = [];
          const size = num(a('sz'), 1800) * fontScale;
          s.push(`font-size:${((size * 127) / CX * 100).toFixed(4)}cqw`);
          if (a('b') === '1') s.push('font-weight:700');
          if (a('i') === '1') s.push('font-style:italic');
          if (a('u') && a('u') !== 'none') s.push('text-decoration:underline');
          const col = defs.map((d) => colorOf(kid(d, 'solidFill'), th)).find(Boolean);
          if (col) s.push(`color:${col}`);
          const face = defs.map((d) => kid(d, 'latin')?.getAttribute('typeface')).find((t) => t && !t.startsWith('+'));
          if (face) s.push(`font-family:'${face.replace(/'/g, '')}',Calibri,'Segoe UI',system-ui,sans-serif`);
          return s.join(';');
        };
        let any = false;
        const firstRun = kids(p, 'r')[0];
        if (bullet) {
          const b = document.createElement('span');
          b.className = 'bu'; b.textContent = bullet + ' ';
          b.style.cssText = runStyle(kid(firstRun, 'rPr'));
          para.appendChild(b);
        }
        for (const r of Array.from(p.children)) {
          if (r.localName === 'br') { para.appendChild(document.createElement('br')); continue; }
          if (r.localName !== 'r' && r.localName !== 'fld') continue;
          const t = kid(r, 't')?.textContent ?? '';
          if (!t) continue;
          const wrap = document.createElement('span');
          wrap.style.cssText = runStyle(kid(r, 'rPr'));
          for (const part of t.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) wrap.appendChild(document.createTextNode(' '));
            else {
              const w = document.createElement('span');
              w.className = 'w'; w.dataset.i = String(wordCount++); w.textContent = part;
              wrap.appendChild(w); any = true;
            }
          }
          para.appendChild(wrap);
        }
        if (!any) { para.style.minHeight = '1em'; if (!para.textContent?.trim()) { host.appendChild(para); continue; } }
        para.dataset.b = String(blockCount++); para.dataset.k = 'p';
        host.appendChild(para);
      }
    }

    async function addShape(sp: Element, tf: Tf) {
      const ph = phOf(sp);
      let xf = xfrmOf(sp);
      if (!xf && ph) xf = xfrmOf(findPh(layoutDoc, ph)) ?? xfrmOf(findPh(masterDoc, ph));
      const body = kid(sp, 'txBody');
      if (!xf) return;
      const spPr = kid(sp, 'spPr');
      const box = document.createElement('div');
      box.className = 'sl-box';
      place(box, xf, tf);
      const fill = fillColor(spPr, th);
      if (fill) box.style.background = fill;
      const ln = kid(spPr, 'ln');
      const lc = ln && !kid(ln, 'noFill') ? colorOf(kid(ln, 'solidFill'), th) : null;
      if (lc) box.style.border = `${Math.max(1, num(ln!.getAttribute('w'), 12700) / 12700)}px solid ${lc}`;
      const geom = kid(spPr, 'prstGeom')?.getAttribute('prst');
      if (geom === 'ellipse') box.style.borderRadius = '50%'; else if (geom === 'roundRect') box.style.borderRadius = '8%';
      if (body && body.textContent?.trim()) {
        const bodyPr = kid(body, 'bodyPr');
        const auto = bodyPr && kid(bodyPr, 'normAutofit');
        const fs = auto ? num(auto.getAttribute('fontScale'), 100000) / 100000 : 1;
        const pad = (n: string, d: number) => cqw(num(bodyPr?.getAttribute(n), d));
        box.style.padding = `${pad('tIns', 45720)} ${pad('rIns', 91440)} ${pad('bIns', 45720)} ${pad('lIns', 91440)}`;
        const anchor = bodyPr?.getAttribute('anchor') ?? (ph?.type === 'title' ? 'ctr' : 't');
        box.style.justifyContent = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';
        if (bodyPr?.getAttribute('wrap') === 'none') box.style.whiteSpace = 'nowrap';
        box.classList.add('sl-text');
        fillText(box, body, styleFor(ph, sp), fs);
      }
      if (fill || lc || box.classList.contains('sl-text')) slide.appendChild(box);
    }

    async function addTable(gf: Element, tf: Tf) {
      const tbl = desc(gf, 'tbl')[0], xf = xfrmOf(gf);
      if (!tbl || !xf) return;
      const wrap = document.createElement('div');
      wrap.className = 'sl-box'; place(wrap, xf, tf);
      const t = document.createElement('table');
      t.className = 'sl-table';
      const cols = desc(tbl, 'gridCol').map((g) => num(g.getAttribute('w')));
      const total = cols.reduce((a, b) => a + b, 0) || 1;
      const cg = document.createElement('colgroup');
      for (const c of cols) { const e = document.createElement('col'); e.style.width = `${((c / total) * 100).toFixed(2)}%`; cg.appendChild(e); }
      t.appendChild(cg);
      for (const tr of kids(tbl, 'tr')) {
        const row = document.createElement('tr');
        row.style.height = `${((num(tr.getAttribute('h')) / xf.h) * 100).toFixed(2)}%`;
        for (const tc of kids(tr, 'tc')) {
          const td = document.createElement('td');
          const f = fillColor(kid(tc, 'tcPr'), th);
          if (f) td.style.background = f;
          const b = kid(tc, 'txBody');
          if (b) fillText(td, b, [], 1);
          row.appendChild(td);
        }
        t.appendChild(row);
      }
      wrap.appendChild(t);
      slide.appendChild(wrap);
    }

    async function walk(tree: Element, tf: Tf) {
      for (const c of Array.from(tree.children)) {
        if (c.localName === 'sp') await addShape(c, tf);
        else if (c.localName === 'pic') await addPic(c, tf);
        else if (c.localName === 'graphicFrame') await addTable(c, tf);
        else if (c.localName === 'grpSp') {
          const x = desc(c, 'xfrm')[0];
          const off = kid(x, 'off'), ext = kid(x, 'ext'), cho = kid(x, 'chOff'), che = kid(x, 'chExt');
          if (!off || !ext || !cho || !che) { await walk(c, tf); continue; }
          const kx = num(ext.getAttribute('cx')) / (num(che.getAttribute('cx')) || 1), ky = num(ext.getAttribute('cy')) / (num(che.getAttribute('cy')) || 1);
          await walk(c, {
            ox: tf.ox + (num(off.getAttribute('x')) - num(cho.getAttribute('x')) * kx) * tf.sx,
            oy: tf.oy + (num(off.getAttribute('y')) - num(cho.getAttribute('y')) * ky) * tf.sy,
            sx: tf.sx * kx, sy: tf.sy * ky,
          });
        }
      }
    }
    const tree = desc(slideDoc, 'spTree')[0];
    if (tree) await walk(tree, { ox: 0, oy: 0, sx: 1, sy: 1 });
    if (dead.v) return ctl;
    const holder = document.createElement('div');
    holder.className = 'slide-wrap';
    holder.append(slide, label);
    container.appendChild(holder);
  }

  // title: document properties, else first slide's first words
  const core = await xml('docProps/core.xml');
  const t = core && desc(core, 'title')[0]?.textContent?.trim();
  if (t) ctl.title = t;
  else { const first = container.querySelector('.slide .w'); if (first) ctl.title = Array.from(container.querySelector('.slide')!.querySelectorAll('.w')).slice(0, 8).map((w) => w.textContent).join(' '); }
  return ctl;
}
