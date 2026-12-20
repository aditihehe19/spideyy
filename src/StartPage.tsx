import { useRef, useState } from 'react';
import { parseArxivId } from '../shared/arxiv';
import type { Source } from './load';

export default function StartPage({ open }: { open: (s: Source) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const submit = (raw: string) => {
    if (!raw.trim()) return setError('Paste an arXiv link or ID first');
    const id = parseArxivId(raw);
    if (!id) return setError('That is not an arXiv link. To open a file, drop it above.');
    open({ kind: 'arxiv', id: id.full });
  };
  return (
    <main className="start">
      <h1>Spidey</h1>
      <p className="tagline">Let a spider crawl over your reading.</p>
      <div
        className={'drop' + (over ? ' over' : '')}
        onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}
        onClick={() => input.current?.click()} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter') input.current?.click(); }}
      >
        <div className="drop-big">Drop a file here</div>
        <div className="drop-small">PDF, PowerPoint (.pptx), text or Markdown · or <u>choose a file</u></div>
        <input ref={input} type="file" hidden accept=".pdf,.pptx,.txt,.md,.markdown,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) open({ kind: 'file', file: f }); }} />
      </div>
      <div className="or">or an arXiv paper</div>
      <form className="start-form" onSubmit={(e) => { e.preventDefault(); submit(value); }}>
        <input spellCheck={false} className={error ? 'bad' : ''} value={value} placeholder="Paste an arXiv link or ID"
          onChange={(e) => { setValue(e.target.value); setError(null); }} />
        <button type="submit">Go</button>
      </form>
      <div className="start-error">{error}</div>
      <a className="example" href="?paper=1706.03762" onClick={(e) => { e.preventDefault(); open({ kind: 'arxiv', id: '1706.03762' }); }}>Try 1706.03762</a>
    </main>
  );
}
