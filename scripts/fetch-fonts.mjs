// Downloads Latin Modern fonts from CTAN into public/fonts (skips files that exist; never fails the build).
import fs from 'node:fs/promises';
import path from 'node:path';
const dir = path.resolve('public/fonts');
const base = 'https://mirrors.ctan.org/fonts';
const files = {
  'lmroman10-regular.otf': `${base}/lm/fonts/opentype/public/lm/lmroman10-regular.otf`,
  'lmroman10-bold.otf': `${base}/lm/fonts/opentype/public/lm/lmroman10-bold.otf`,
  'lmroman10-italic.otf': `${base}/lm/fonts/opentype/public/lm/lmroman10-italic.otf`,
  'lmroman10-bolditalic.otf': `${base}/lm/fonts/opentype/public/lm/lmroman10-bolditalic.otf`,
  'latinmodern-math.otf': `${base}/lm-math/opentype/latinmodern-math.otf`,
};
await fs.mkdir(dir, { recursive: true });
for (const [name, url] of Object.entries(files)) {
  const out = path.join(dir, name);
  if (await fs.stat(out).then((s) => s.size > 1000).catch(() => false)) continue;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await fs.writeFile(out, Buffer.from(await res.arrayBuffer()));
    console.log('fonts: downloaded', name);
  } catch (e) {
    console.warn(`fonts: could not download ${name} (${e.message}). The page falls back to a serif font. Download it from ${url} into public/fonts/.`);
  }
}
