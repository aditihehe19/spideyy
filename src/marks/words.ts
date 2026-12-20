const FILLER = new Set((
  'a an the of in on at to for from by with without within into onto over under between among through during before after about against as than ' +
  'that this these those which who whom whose what when where while whereas and or but nor so yet if then else not no also however thus therefore hence ' +
  'moreover furthermore although though because since unless until we our ours us i me my you your he she it its they them their his her ' +
  'is are was were be been being am do does did done have has had having can could may might must shall should will would ' +
  'e.g i.e e.g. i.e. et al al. etc such each both either neither other another some any all more most very much many few just only even still via per upon again further here there how why'
).split(/\s+/));

const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}%×]+$/gu;
export const cleanWord = (t: string) => t.replace(EDGE, '');

export function isMeaningful(text: string, isCite: boolean): boolean {
  if (isCite) return false;
  const c = cleanWord(text);
  if (!/[\p{L}\p{N}]/u.test(c)) return false;
  if (/^\p{L}$/u.test(c)) return false;
  return !FILLER.has(c.toLowerCase());
}

const METRICS = new Set(['bleu', 'accuracy', 'f1', '%', 'x', '×', 'params', 'parameters', 'gpu', 'gpus', 'day', 'days', 'hour', 'hours']);
const NUM = /^\d+(?:[.,]\d+)?$/;
const NUM_UNIT = /^\d+(?:[.,]\d+)?(?:%|x|×)$/i;

/** kind: 0 none, 1 key-result number, 2 key-result metric, 3 model-name candidate */
export interface Analysis { meaningful: Uint8Array; kind: Uint8Array; model: string | null }

const IGNORE = new Set(['We', 'The', 'Section', 'Figure', 'Table', 'In', 'This', 'Our', 'It', 'A', 'An', 'Equation', 'Appendix', 'Fig', 'Eq', 'These', 'Their', 'However', 'For', 'To', 'Here']);
function nameLike(w: string) {
  const l = w.replace(/[^A-Za-z0-9]/g, '');
  if (l.length < 2 || IGNORE.has(l)) return false;
  const caps = (l.match(/[A-Z]/g) ?? []).length;
  return caps >= 2 || (/^[A-Z]/.test(l) && /\d/.test(l));
}
const capitalized = (w: string) => /^[A-Z][a-z]/.test(w) && !IGNORE.has(w);
const INTRO = new Set(['propose', 'proposes', 'proposed', 'introduce', 'introduces', 'introduced', 'present', 'presents', 'presented', 'develop', 'develops']);
const NAMING = new Set(['called', 'named', 'dubbed']);

export function detectModel(title: string, words: string[], cite: Uint8Array | boolean[]): string | null {
  const score = new Map<string, number>();
  const add = (w: string, n: number) => score.set(w, (score.get(w) ?? 0) + n);
  const colon = title.indexOf(':');
  title.split(/\s+/).forEach((tok, _i, _a) => {
    const w = cleanWord(tok);
    if (!w || !nameLike(w)) return;
    const pos = title.indexOf(tok);
    add(w, colon === -1 || pos < colon ? (colon === -1 ? 2 : 6) : 2);
  });
  const n = words.length;
  for (let i = 0; i < n; i++) {
    if (cite[i]) continue;
    const lw = cleanWord(words[i]).toLowerCase();
    let window = 0;
    if (INTRO.has(lw) && i > 0 && cleanWord(words[i - 1]).toLowerCase() === 'we') window = 12;
    else if (NAMING.has(lw)) window = 4;
    if (!window) continue;
    let firstCap: string | null = null, found: string | null = null;
    for (let j = i + 1; j < Math.min(n, i + 1 + window); j++) {
      const w = cleanWord(words[j]);
      if (w && nameLike(w)) { found = w; break; }
      if (!firstCap && w && capitalized(w)) firstCap = w;
      if (/[.!?]$/.test(words[j]) && !/^(al|etc|e\.g|i\.e)\.$/i.test(words[j])) break;
    }
    const pick = found ?? firstCap;
    if (pick) add(pick, 3);
  }
  let best: string | null = null, bs = 0;
  for (const [w, s] of score) if (s > bs) { best = w; bs = s; }
  return best;
}

export function analyze(texts: string[], cite: boolean[], block: Int32Array, title: string): Analysis {
  const n = texts.length;
  const meaningful = new Uint8Array(n), kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) meaningful[i] = isMeaningful(texts[i], cite[i]) ? 1 : 0;
  for (let i = 0; i < n; i++) {
    if (cite[i]) continue;
    const t = cleanWord(texts[i]);
    if (NUM_UNIT.test(t)) { kind[i] = 1; continue; }
    if (NUM.test(t) && i + 1 < n && block[i + 1] === block[i] && !cite[i + 1] && METRICS.has(cleanWord(texts[i + 1]).toLowerCase())) {
      kind[i] = 1; kind[i + 1] = 2;
    }
  }
  const model = detectModel(title, texts, cite);
  if (model) for (let i = 0; i < n; i++) if (!kind[i] && !cite[i] && cleanWord(texts[i]).replace(/['’]s$/, '') === model) kind[i] = 3;
  return { meaningful, kind, model };
}
