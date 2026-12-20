import type { Paper } from '../shared/types';
import { parseArxivId } from '../shared/arxiv';
import { LoadError, loadArxiv } from './arxiv/fetch';
import { textToPaper } from './docs/text';
import JSZip from 'jszip';

export type Source = { kind: 'arxiv'; id: string } | { kind: 'file'; file: File } | { kind: 'url'; url: string };
export type Loaded =
  | { type: 'paper'; paper: Paper }
  | { type: 'pdf' | 'pptx'; data: ArrayBuffer; name: string; id: string };

const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'text', 'log', 'csv']);

export class NeedAccess extends Error { constructor(public origin: string, message: string) { super(message); } }

export async function loadSource(src: Source): Promise<Loaded> {
  if (src.kind === 'arxiv') {
    const id = parseArxivId(src.id);
    if (!id) throw new LoadError('not_found', 'That does not look like an arXiv link or ID.');
    return { type: 'paper', paper: await loadArxiv(id) };
  }
  let name: string, buf: ArrayBuffer;
  if (src.kind === 'file') { name = src.file.name; buf = await src.file.arrayBuffer(); }
  else {
    const u = new URL(src.url);
    name = decodeURIComponent(u.pathname.split('/').pop() || 'document');
    try {
      const res = await fetch(src.url);
      if (!res.ok) throw new LoadError('not_found', `The server answered ${res.status} for that file.`);
      buf = await res.arrayBuffer();
    } catch (e) {
      if (e instanceof LoadError) throw e;
      if (u.protocol === 'file:')
        throw new LoadError('blocked', 'Chrome does not let extensions read local files unless you allow it. Open chrome://extensions, choose Spidey, Details, and turn on "Allow access to file URLs". Or just drop the file onto this page.');
      throw new NeedAccess(u.origin, `Spidey needs permission to read files from ${u.host}.`);
    }
  }
  const head = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  const id = `${name}:${buf.byteLength}`;
  const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (isPdf || ext === 'pdf') {
    if (!isPdf) throw new LoadError('unsupported', 'That file is named .pdf but is not a PDF.');
    return { type: 'pdf', data: buf, name, id };
  }
  if (isZip) {
    const zip = await JSZip.loadAsync(buf.slice(0));
    if (zip.file('ppt/presentation.xml')) return { type: 'pptx', data: buf, name, id };
    if (zip.file('word/document.xml')) throw new LoadError('unsupported', 'Word documents are not supported yet. Export it as PDF and open that.');
    throw new LoadError('unsupported', 'That archive is not a PowerPoint (.pptx) file.');
  }
  if (ext === 'ppt') throw new LoadError('unsupported', 'Old .ppt files are not supported. In PowerPoint use Save As, choose .pptx (or PDF), and open that.');
  if (ext === 'doc') throw new LoadError('unsupported', 'Word documents are not supported yet. Export it as PDF and open that.');
  const sample = new Uint8Array(buf, 0, Math.min(2000, buf.byteLength));
  if (TEXT_EXT.has(ext) || !sample.includes(0)) return { type: 'paper', paper: textToPaper(name, new TextDecoder('utf-8').decode(buf), id) };
  throw new LoadError('unsupported', 'Spidey opens PDF, PowerPoint (.pptx), text and Markdown files, and arXiv links.');
}
