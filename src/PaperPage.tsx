import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseArxivId } from '../shared/arxiv';
import type { ApiErrorBody, Paper } from '../shared/types';
import PaperDoc from './paper/PaperDoc';
import Panel from './Panel';
import { Stage, type StageState } from './stage/Stage';
import { getSettings, subscribeSettings, updateSettings } from './settings';

interface Fail { title: string; message: string; retry: boolean }

async function fetchPaper(id: string, signal: AbortSignal): Promise<Paper> {
  let res: Response;
  try { res = await fetch(`/api/paper/${encodeURIComponent(id)}`, { signal }); }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; throw Object.assign(new Error('server'), { server: true }); }
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  if (res.ok && json) return json as Paper;
  if (json && (json as ApiErrorBody).error) throw Object.assign(new Error((json as ApiErrorBody).error.message), { code: (json as ApiErrorBody).error.code });
  throw Object.assign(new Error('server'), { server: true });
}
function toFail(e: unknown): Fail {
  const err = e as { code?: string; server?: boolean; message: string };
  if (err.server) return { title: 'Cannot reach the server', message: 'The API server is not running. Start it with npm run dev.', retry: true };
  if (err.code === 'bad_id') return { title: 'Not an arXiv link', message: err.message, retry: false };
  if (err.code === 'not_found') return { title: 'Paper not found', message: err.message, retry: false };
  if (err.code === 'arxiv_down') return { title: 'arXiv is not answering', message: err.message, retry: true };
  return { title: 'Something went wrong', message: err.message, retry: true };
}

export default function PaperPage({ arg, go }: { arg: string; go: (id: string | null) => void }) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const [fail, setFail] = useState<Fail | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ui, setUi] = useState<StageState>({ paused: false, auto: false });
  const [clean, setClean] = useState(false);
  const [showFps, setShowFps] = useState(false);
  const settings = useSyncExternalStore(subscribeSettings, getSettings);
  const stageRef = useRef<Stage | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fpsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = parseArxivId(arg);
    if (!id) { setFail({ title: 'Not an arXiv link', message: 'That does not look like an arXiv link or ID.', retry: false }); return; }
    setPaper(null); setFail(null);
    const ctl = new AbortController();
    fetchPaper(id.full, ctl.signal).then(setPaper, (e) => { if ((e as Error).name !== 'AbortError') setFail(toFail(e)); });
    return () => ctl.abort();
  }, [arg, attempt]);

  useEffect(() => {
    if (!paper) return;
    const stage = new Stage({
      viewport: viewportRef.current!, scroller: scrollerRef.current!, page: pageRef.current!, canvas: canvasRef.current!,
      paperId: paper.id, title: paper.title, onState: setUi,
    });
    stageRef.current = stage;
    return () => { stage.destroy(); stageRef.current = null; };
  }, [paper]);

  useEffect(() => { stageRef.current?.setFpsEl(showFps ? fpsRef.current : null); }, [showFps, paper]);

  const togglePanel = useCallback(() => updateSettings({ panelOpen: !getSettings().panelOpen }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.key === ' ') { e.preventDefault(); stageRef.current?.togglePause(); }
      else if (k === 'a') stageRef.current?.toggleAuto();
      else if (k === 'c') setClean((v) => !v);
      else if (e.key === 'Escape') setClean(false);
      else if (k === 'h') togglePanel();
      else if (k === 'f') setShowFps((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePanel]);

  const toolbar = (
    <header className="toolbar">
      <button className="brand" onClick={() => go(null)}>Paper Crawler</button>
      <span className="idtag">arXiv:{arg}</span>
      <span className="spacer" />
      {ui.paused && <span className="pill">Paused · Space to resume</span>}
      <button className={'tb' + (ui.auto ? ' on' : '')} onClick={() => stageRef.current?.toggleAuto()}>Auto crawl <kbd>A</kbd></button>
      <button className={'tb' + (clean ? ' on' : '')} onClick={() => setClean(true)}>Clean <kbd>C</kbd></button>
      <button className={'tb' + (settings.panelOpen ? ' on' : '')} onClick={togglePanel}>Panel <kbd>H</kbd></button>
    </header>
  );

  if (fail) return (
    <div className="app">
      {toolbar}
      <main className="error">
        <h2>{fail.title}</h2>
        <p>{fail.message}</p>
        <div className="row">
          <button onClick={() => go(null)}>Back</button>
          {fail.retry && <button className="primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
        </div>
      </main>
    </div>
  );

  if (!paper) return (
    <div className="app">
      {toolbar}
      <div className="skeleton-wrap"><div className="page skeleton" aria-busy="true">
        <div className="sk sk-title" /><div className="sk sk-sub" />
        {Array.from({ length: 14 }, (_, i) => <div key={i} className="sk" style={{ width: i % 5 === 4 ? '55%' : '100%' }} />)}
      </div></div>
    </div>
  );

  return (
    <div className={'app' + (clean ? ' clean' : '')}>
      {toolbar}
      <div className="paper-body">
        <div className="viewport" ref={viewportRef}>
          <div className="scroller" ref={scrollerRef}>
            <div className="page" ref={pageRef}><PaperDoc paper={paper} /></div>
          </div>
          <canvas className="overlay" ref={canvasRef} />
          <div className="fps" ref={fpsRef} hidden={!showFps} />
        </div>
        <Panel
          open={settings.panelOpen}
          paused={ui.paused}
          auto={ui.auto}
          stats={{ marked: 0, total: 0, counts: { pink: 0, cyan: 0, yellow: 0, orange: 0 } }}
          onUndo={() => stageRef.current?.undoMarks(3)}
          onClear={() => stageRef.current?.clearMarks()}
        />
      </div>
    </div>
  );
}
