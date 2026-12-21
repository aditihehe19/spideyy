import { describe, expect, it } from 'vitest';
import { analyze, isMeaningful } from '../src/marks/words';

const run = (text: string, title = 'Some Title') => {
  const texts = text.split(' ');
  const cite = texts.map((t) => /^\[\d+\]$/.test(t));
  const a = analyze(texts, cite, new Int32Array(texts.length), title);
  return { texts, a };
};

describe('word analysis', () => {
  it('skips filler, single letters and citations', () => {
    expect(isMeaningful('the', false)).toBe(false);
    expect(isMeaningful('x', false)).toBe(false);
    expect(isMeaningful('[13]', true)).toBe(false);
    expect(isMeaningful('attention', false)).toBe(true);
  });
  it('finds key results: number plus metric, and attached units', () => {
    const { texts, a } = run('It achieves 28.4 BLEU and 92% accuracy in 3.5 days on 8 GPUs .');
    const kind = (w: string) => a.kind[texts.indexOf(w)];
    expect(kind('28.4')).toBe(1); expect(kind('BLEU')).toBe(2);
    expect(kind('92%')).toBe(1);
    expect(kind('3.5')).toBe(1); expect(kind('days')).toBe(2);
    expect(kind('8')).toBe(1); expect(kind('GPUs')).toBe(2);
  });
  it('detects the model name from "we propose ... the X"', () => {
    const { a } = run('We propose a new simple network architecture, the Transformer, based solely on attention.', 'Attention Is All You Need');
    expect(a.model).toBe('Transformer');
  });
  it('prefers an acronym before the colon in the title', () => {
    expect(run('hello world', 'BERT: Pre-training of Deep Bidirectional Transformers').a.model).toBe('BERT');
  });
});
