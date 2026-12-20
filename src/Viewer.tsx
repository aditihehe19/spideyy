import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import PaperDoc from './paper/PaperDoc';
import Panel from './Panel';
import { Stage, type StageState } from './stage/Stage';
import { getSettings, subscribeSettings, updateSettings } from './settings';
import { loadSource, NeedAccess, type Loaded, type Source } from './load';
import { LoadError } from './arxiv/fetch';
import { mountPdf } from './docs/pdf';
import { mountPptx } from './docs/pptx';
import type { DocController } from './docs/types';

interface Fail { title: string; message: string; retry: boolean; grant?: string }

function toFail(e: unknown): Fail {
  if (e instanceof NeedAccess) return { title: 'Permission needed', message: e.message, retry: false, grant: e.origin };
  if (e instanceof LoadError) {
    const t = { not_found: 'Not found', arxiv_down: 'arXiv is not answering', blocked: 'Cannot read that', unsupported: 'Cannot open this file', internal: 'Something went wrong' }[e.code];
    return { title: t, message: e.message, retry: e.code === 'arxiv_down' || e.code === 'internal' };
  }
  console.error(e);
  return { title: 'Something went wrong', message: (e as Error)?.message || 'This file could not be opened.', retry: true };
}

const sourceLabel = (s: Source) => (s.kind === 'file' ? s.file.name : s.kind === 'arxiv' ? `arXiv:${s.id}` : decodeURIComponent(s.url.split('/').pop() || s.url));

export default function Viewer({ source, open }: { source: Source; open: (s: Source | null) => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [fail, setFail] = useState<Fail | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(true);
  const [noText, setNoText] = useState(false);
  const [ui, setUi] = useState<StageState>({ paused: false, auto: false });
  const [clean, setClean] = useState(false);
  const [showFps, setShowFps] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const settings = useSyncExternalStore(subscribeSettings, getSettings);
  const stageRef = useRef<Stage | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fpsRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    setLoaded(null); setFail(null); setBusy(true);
    loadSource(source).then((l) => { if (live) setLoaded(l); }, (e) => { if (live) { setFail(toFail(e)); setBusy(false); } });
    return () => { live = false; };
  }, [source, attempt]);

  useEffect(() => {
    if (!loaded) return;
    let dead = false;
    let stage: Stage | null = null;
    let ctl: DocController | null = null;
    (async () => {
      try {
        const page = pageRef.current!;
        let opts: { id: string; title: string; lineHeight?: number; reflow: boolean };
        if (loaded.type === 'paper') opts = { id: loaded.paper.id, title: loaded.paper.title, reflow: true };
        else {
          ctl = loaded.type === 'pdf' ? await mountPdf(page, loaded.data, loaded.name, scrollerRef.current!) : await mountPptx(page, loaded.data, loaded.name);
          if (dead) { ctl.dispose(); return; }
          opts = { id: loaded.id, title: ctl.title, lineHeight: 29, reflow: false };
          setNoText(!ctl.hasText());
        }
        setBusy(false);
        stage = new Stage({
          viewport: viewportRef.current!, scroller: scrollerRef.current!, page, canvas: canvasRef.current!,
          paperId: opts.id, title: opts.title, lineHeight: opts.lineHeight, reflow: opts.reflow, onState: setUi,
        });
        if (ctl) ctl.onWords = () => { stage?.refresh(); if (ctl?.hasText()) setNoText(false); };
        stageRef.current = stage;
        setStageReady(true);
      } catch (e) { if (!dead) { setFail(toFail(e)); setBusy(false); } }
    })();
    return () => { dead = true; stage?.destroy(); ctl?.dispose(); stageRef.current = null; setStageReady(false); };
  }, [loaded]);

  useEffect(() => { stageRef.current?.setFpsEl(showFps ? fpsRef.current : null); }, [showFps, stageReady]);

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

  const grant = async (origin: string) => {
    try {
      const ok = await chrome.permissions.request({ origins: [origin + '/*'] });
      if (ok) setAttempt((n) => n + 1);
    } catch { setFail({ title: 'Cannot ask for permission', message: 'Drop the file onto this page instead.', retry: false }); }
  };

  const toolbar = (
    <header className="toolbar">
      <button className="brand" onClick={() => open(null)}>Spidey</button>
      <span className="idtag" title={sourceLabel(source)}>{sourceLabel(source)}</span>
      <span className="spacer" />
      {ui.paused && <span className="pill">Paused · Space to resume</span>}
      <button className="tb" onClick={() => fileInput.current?.click()}>Open file</button>
      <input ref={fileInput} type="file" hidden accept=".pdf,.pptx,.txt,.md,.markdown,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) open({ kind: 'file', file: f }); }} />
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
          <button onClick={() => open(null)}>Back</button>
          {fail.grant && <button className="primary" onClick={() => grant(fail.grant!)}>Allow access</button>}
          {fail.retry && <button className="primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
        </div>
      </main>
    </div>
  );

  const flat = loaded && loaded.type !== 'paper';
  return (
    <div className={'app' + (clean ? ' clean' : '')}>
      {toolbar}
      <div className="paper-body">
        <div className="viewport" ref={viewportRef}>
          <div className="scroller" ref={scrollerRef}>
            {loaded?.type === 'paper'
              ? <div className="page" ref={pageRef}><PaperDoc paper={loaded.paper} /></div>
              : loaded ? <div className={'page stack ' + loaded.type} ref={pageRef} /> : null}
            {busy && (
              <div className="page skeleton" aria-busy="true">
                <div className="sk sk-title" /><div className="sk sk-sub" />
                {Array.from({ length: 12 }, (_, i) => <div key={i} className="sk" style={{ width: i % 5 === 4 ? '55%' : '100%' }} />)}
              </div>
            )}
          </div>
          <canvas className="overlay" ref={canvasRef} />
          {flat && noText && !busy && <div className="notext">No selectable text found here (a scanned document?). The spider can still wander, but there is nothing to mark.</div>}
          <div className="fps" ref={fpsRef} hidden={!showFps} />
        </div>
        <Panel open={settings.panelOpen} onClear={() => stageRef.current?.clearMarks()} />
      </div>
    </div>
  );
}
