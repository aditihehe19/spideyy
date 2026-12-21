import { describe, expect, it } from 'vitest';
import { cacheKey, parseArxivId } from '../shared/arxiv';

describe('parseArxivId', () => {
  it('reads bare ids, with and without a version', () => {
    expect(parseArxivId('1706.03762')).toEqual({ base: '1706.03762', version: null, full: '1706.03762' });
    expect(parseArxivId('2401.01234v3')?.full).toBe('2401.01234v3');
  });
  it('reads abs, pdf and html links', () => {
    expect(parseArxivId('https://arxiv.org/abs/1706.03762v5/')?.base).toBe('1706.03762');
    expect(parseArxivId('arxiv.org/pdf/2401.01234v3.pdf?x=1')?.full).toBe('2401.01234v3');
    expect(parseArxivId('https://export.arxiv.org/abs/1706.03762')?.base).toBe('1706.03762');
  });
  it('normalizes old-style ids', () => {
    expect(parseArxivId('math.ag/0601001v2')?.full).toBe('math.AG/0601001v2');
    expect(parseArxivId('hep-th/9901001')?.base).toBe('hep-th/9901001');
  });
  it('rejects everything else', () => {
    for (const bad of ['', '   ', 'hello', 'http://example.com/abs/1706.03762', '12345'])
      expect(parseArxivId(bad)).toBeNull();
  });
  it('makes filesystem-safe cache keys', () => { expect(cacheKey('hep-th/9901001')).toBe('hep-th_9901001'); });
});
