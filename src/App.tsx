import { useCallback, useEffect, useState } from 'react';
import StartPage from './StartPage';
import Viewer from './Viewer';
import type { Source } from './load';

function fromUrl(): Source | null {
  const q = new URLSearchParams(location.search);
  const paper = q.get('paper'), src = q.get('src');
  return paper ? { kind: 'arxiv', id: paper } : src ? { kind: 'url', url: src } : null;
}
const keyOf = (s: Source) => (s.kind === 'file' ? `f:${s.file.name}:${s.file.size}:${s.file.lastModified}` : s.kind === 'url' ? 'u:' + s.url : 'a:' + s.id);

export default function App() {
  const [source, setSource] = useState<Source | null>(fromUrl);
  useEffect(() => {
    const on = () => setSource(fromUrl());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);

  const open = useCallback((next: Source | null) => {
    const u = new URL(location.href);
    u.searchParams.delete('paper'); u.searchParams.delete('src');
    if (next?.kind === 'arxiv') u.searchParams.set('paper', next.id);
    else if (next?.kind === 'url') u.searchParams.set('src', next.url);
    history.pushState(null, '', u);
    setSource(next);
  }, []);

  // drop a file anywhere to open it
  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) { e.preventDefault(); open({ kind: 'file', file: f }); }
    };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [open]);

  return source ? <Viewer key={keyOf(source)} source={source} open={open} /> : <StartPage open={open} />;
}
