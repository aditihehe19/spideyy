import { parseArxivId } from '../shared/arxiv';
import { blockText } from '../shared/text';
import { loadPaper } from '../server/paperStore';

const args = process.argv.slice(2);
const full = args.includes('--full');
const refresh = args.includes('--refresh');
const input = args.find((a) => !a.startsWith('--'));
const id = input ? parseArxivId(input) : null;
if (!id) { console.error('Usage: npm run print-paper -- <arXiv link or ID> [--full] [--refresh]'); process.exit(1); }

const p = await loadPaper(id, { refresh });
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
console.log(`${p.title}\n${p.authors.join(', ')}\nsource: ${p.source}  license: ${p.license?.name ?? 'unknown'}  published: ${p.published}\n`);
console.log('Abstract');
for (const b of p.abstract) console.log(full ? '  ' + blockText(b) : `  (${words(blockText(b))} words)`);
for (const s of p.sections) {
  const text = s.blocks.map(blockText);
  console.log(`${'  '.repeat(s.level - 1)}${s.number ?? '-'} ${s.heading}  [${s.blocks.length} blocks, ${text.reduce((n, t) => n + words(t), 0)} words]`);
  if (full) for (const t of text) console.log(`${'  '.repeat(s.level)}${t}\n`);
}
