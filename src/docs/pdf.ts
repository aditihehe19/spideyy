import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { DocController } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ASSETS = (p: string) => new URL(p, document.baseURI).href;
const MAX_CANVASES = 14;

interface Seg { x: number; w: number; base: number; h: number; str: string; font: string }
interface Line { segs: Seg[]; x0: number; x1: number; base: number; h: number }

let measureCtx: CanvasRenderingContext2D | null = null;
const measure = (font: string, str: string) => {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = font;
  return measureCtx.measureText(str).width || str.length;
};

/** Text items -> segments (touching items merged) -> lines -> paragraph-like blocks. */
async function extract(page: PDFPageProxy) {
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const segs: Seg[] = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = pdfjs.Util.transform(vp.transform, it.transform);
    const h = Math.hypot(t[2], t[3]);
    if (h < 2 || Math.abs(t[1]) > 0.2 * Math.abs(t[0])) continue; // skip rotated/vertical text
    const style = content.styles[it.fontName];
    const seg: Seg = { x: t[4], w: it.width, base: t[5], h, str: it.str, font: `${h.toFixed(1)}px ${style?.fontFamily || 'sans-serif'}` };
    const prev = segs[segs.length - 1];
    if (prev && Math.abs(prev.base - seg.base) < 0.35 * Math.max(prev.h, seg.h)) {
      const gap = seg.x - (prev.x + prev.w);
      if (gap > -0.6 * seg.h && gap < 0.18 * seg.h) { // touching: one word split across items
        prev.str += seg.str; prev.w = seg.x + seg.w - prev.x; continue;
      }
    }
    segs.push(seg);
  }
  const lines: Line[] = [];
  for (const s of segs) {
    const ln = lines[lines.length - 1];
    if (ln && Math.abs(ln.base - s.base) < 0.5 * Math.max(ln.h, s.h) && s.x > ln.x0 - s.h) {
      ln.segs.push(s); ln.x1 = Math.max(ln.x1, s.x + s.w); ln.h = Math.max(ln.h, s.h);
    } else lines.push({ segs: [s], x0: s.x, x1: s.x + s.w, base: s.base, h: s.h });
  }
  // paragraph grouping: a new block starts when the gap is clearly bigger than this page's normal line pitch
  const pitches: number[] = [];
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1], b = lines[k], dy = b.base - a.base;
    if (dy > 0.3 * b.h && dy < 2.6 * b.h && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.3 * Math.min(a.x1 - a.x0, b.x1 - b.x0)) pitches.push(dy / b.h);
  }
  pitches.sort((x, y) => x - y);
  const median = pitches.length ? pitches[Math.floor(pitches.length / 2)] : 1.3;
  const limit = Math.min(2.2, Math.max(1.2, median * 1.35));
  const blocks: Line[][] = [];
  for (const ln of lines) {
    const b = blocks[blocks.length - 1];
    const prev = b?.[b.length - 1];
    if (prev) {
      const dy = ln.base - prev.base, ov = Math.min(prev.x1, ln.x1) - Math.max(prev.x0, ln.x0);
      const r = ln.h / prev.h;
      if (dy > 0.3 * ln.h && dy < limit * ln.h && ov > 0.3 * Math.min(prev.x1 - prev.x0, ln.x1 - ln.x0) && r > 0.7 && r < 1.4) { b.push(ln); continue; }
    }
    blocks.push([ln]);
  }
  return { vp, blocks };
}

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

export async function mountPdf(container: HTMLElement, data: ArrayBuffer, name: string, scroller: HTMLElement): Promise<DocController> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(data), cMapUrl: ASSETS('pdfjs/cmaps/'), cMapPacked: true,
    standardFontDataUrl: ASSETS('pdfjs/standard_fonts/'), isEvalSupported: false,
  });
  const pdf: PDFDocumentProxy = await task.promise;
  let dead = false;
  let words = 0;
  const ctl: DocController = {
    title: name.replace(/\.pdf$/i, ''), onWords: null, hasText: () => words > 0,
    dispose() { dead = true; io.disconnect(); void pdf.destroy(); },
  };
  try {
    const meta = (await pdf.getMetadata()).info as { Title?: string } | undefined;
    if (meta?.Title && meta.Title.trim().length > 3) ctl.title = meta.Title.trim();
  } catch { /* ignore */ }

  // placeholders with the right aspect ratio, so the scroll height is final from the start
  const pages: PDFPageProxy[] = [];
  for (let i = 1; i <= pdf.numPages; i += 25) {
    const chunk = await Promise.all(Array.from({ length: Math.min(25, pdf.numPages - i + 1) }, (_, k) => pdf.getPage(i + k)));
    pages.push(...chunk);
    if (dead) return ctl;
  }
  container.replaceChildren();
  interface St { el: HTMLElement; text: boolean; canvas: HTMLCanvasElement | null; busy: boolean }
  const sts: St[] = pages.map((p, i) => {
    const vp = p.getViewport({ scale: 1 });
    const el = document.createElement('section');
    el.className = 'pdfpage'; el.dataset.pg = String(i);
    el.style.aspectRatio = `${vp.width} / ${vp.height}`;
    container.appendChild(el);
    return { el, text: false, canvas: null, busy: false };
  });

  const rendered: number[] = [];
  async function buildText(i: number) {
    const st = sts[i];
    if (st.text) return;
    st.text = true;
    const { vp, blocks } = await extract(pages[i]);
    if (dead) return;
    const layer = document.createElement('div');
    layer.className = 'ptext';
    let wi = 0;
    blocks.forEach((b, bi) => {
      const x0 = Math.min(...b.map((l) => l.x0)), x1 = Math.max(...b.map((l) => l.x1));
      const top = Math.min(...b.map((l) => l.base - 0.82 * l.h)), bottom = Math.max(...b.map((l) => l.base + 0.2 * l.h));
      const bw = x1 - x0, bh = bottom - top;
      if (bw <= 0 || bh <= 0) return;
      const blk = document.createElement('div');
      blk.className = 'pblock'; blk.dataset.b = String(i * 10000 + bi); blk.dataset.k = 'p';
      blk.style.cssText = `left:${pct(x0, vp.width)};top:${pct(top, vp.height)};width:${pct(bw, vp.width)};height:${pct(bh, vp.height)}`;
      for (const ln of b) for (const s of ln.segs) {
        const full = measure(s.font, s.str);
        for (const m of s.str.matchAll(/\S+/g)) {
          const pre = measure(s.font, s.str.slice(0, m.index)), end = measure(s.font, s.str.slice(0, m.index! + m[0].length));
          const wx = s.x + (pre / full) * s.w, ww = ((end - pre) / full) * s.w;
          const sp = document.createElement('span');
          sp.className = 'w'; sp.dataset.i = String(i * 100000 + wi++);
          sp.style.cssText = `left:${pct(wx - x0, bw)};top:${pct(s.base - 0.82 * s.h - top, bh)};width:${pct(ww, bw)};height:${pct(1.02 * s.h, bh)}`;
          sp.textContent = m[0];
          blk.appendChild(sp);
        }
      }
      layer.appendChild(blk);
    });
    words += wi;
    st.el.appendChild(layer);
  }
  async function draw(i: number) {
    const st = sts[i];
    if (st.canvas || st.busy) return;
    st.busy = true;
    try {
      const base = pages[i].getViewport({ scale: 1 });
      const cssW = st.el.clientWidth || 800;
      const scale = Math.min(3, Math.max(0.5, (cssW * (window.devicePixelRatio || 1)) / base.width));
      const vp = pages[i].getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      await pages[i].render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
      if (dead) return;
      st.el.prepend(canvas); st.canvas = canvas;
      rendered.push(i);
      while (rendered.length > MAX_CANVASES) { const old = sts[rendered.shift()!]; old.canvas?.remove(); old.canvas = null; }
    } catch (e) { if (!dead) console.warn('pdf render failed', e); }
    finally { st.busy = false; }
  }

  let queue: Promise<void> = Promise.resolve();
  let notify = 0;
  const need = (i: number) => {
    queue = queue.then(async () => {
      if (dead) return;
      const hadText = sts[i].text;
      await buildText(i);
      if (!hadText && !notify) notify = requestAnimationFrame(() => { notify = 0; ctl.onWords?.(); });
      await draw(i);
    }).catch(() => undefined);
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) need(Number((e.target as HTMLElement).dataset.pg));
  }, { root: scroller, rootMargin: '1400px 0px' });

  // the first pages are ready before the stage starts, so it already has words to work with
  for (let i = 0; i < Math.min(3, sts.length); i++) await buildText(i);
  sts.forEach((s) => io.observe(s.el));
  return ctl;
}
