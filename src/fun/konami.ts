const SEQ = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** Detects the Konami code without stealing keys: only the final b and a are swallowed (so they do not toggle bugs / auto crawl). */
export class Konami {
  private i = 0;
  feed(key: string): 'pass' | 'consumed' | 'trigger' {
    const k = key.length === 1 ? key.toLowerCase() : key;
    if (k === SEQ[this.i]) {
      this.i++;
      if (this.i === SEQ.length) { this.i = 0; return 'trigger'; }
      return this.i >= 9 ? 'consumed' : 'pass';
    }
    this.i = k === SEQ[0] ? 1 : 0;
    return 'pass';
  }
}
