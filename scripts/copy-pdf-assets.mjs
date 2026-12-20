// Copies pdf.js CMaps and standard fonts into public/pdfjs (needed for CJK text and non-embedded fonts).
import fs from 'node:fs/promises';
import path from 'node:path';
const src = path.resolve('node_modules/pdfjs-dist');
for (const d of ['cmaps', 'standard_fonts']) {
  const to = path.resolve('public/pdfjs', d);
  try { await fs.access(to); continue; } catch { /* copy below */ }
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.cp(path.join(src, d), to, { recursive: true });
  console.log('pdfjs: copied', d);
}
