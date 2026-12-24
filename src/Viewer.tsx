import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import PaperDoc from './paper/PaperDoc';
import Panel from './Panel';
import ExtractModal from './ExtractModal';
import type { MarkStats } from './marks/MarkEngine';
import { Stage, type StageState } from './stage/Stage';
import { getSettings, subscribeSettings, updateSettings, type DocFontMode, type ThemeMode } from './settings';
import { loadSource, NeedAccess, type Loaded, type Source } from './load';
import { LoadError } from './arxiv/fetch';
import Toasts from './fun/Toasts';
import { Konami } from './fun/konami';
import { mountPdf } from './docs/pdf';
import { mountPptx } from './docs/pptx';
import type { DocController } from './docs/types';

interface Fail { title: string; message: string; retry: boolean; grant?: string }

const EMPTY_STATS: MarkStats = { marked: 0, total: 0, counts: { pink: 0, cyan: 0, yellow: 0, orange: 0 } };
const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'blend', label: 'Blend' },
  { id: 'decker', label: 'Decker' },
  { id: 'widgets', label: 'Widgets' },
];
const FONTS: { id: DocFontMode; label: string }[] = [
  { id: 'zine', label: 'Zine' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'mono', label: 'Mono' },
];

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
  const [stats, setStats] = useState<MarkStats>(EMPTY_STATS);
  const [clean, setClean] = useState(false);
  const [showFps, setShowFps] = useState(false);
  const [showExtract, setShowExtract] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [pop, setPop] = useState<{ id: number; x: number; y: number; text: string } | null>(null);
  const [overlayActive, setOverlayActive] = useState(false);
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
    setLoaded(null); setFail(null); setBusy(true); setStats(EMPTY_STATS);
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
          paperId: opts.id, title: opts.title, lineHeight: opts.lineHeight, reflow: opts.reflow,
          onState: setUi, onStats: setStats,
        });
        if (ctl) ctl.onWords = () => { stage?.refresh(); if (ctl?.hasText()) setNoText(false); };
        stageRef.current = stage;
        setStageReady(true);
      } catch (e) { if (!dead) { setFail(toFail(e)); setBusy(false); } }
    })();
    return () => { dead = true; stage?.destroy(); ctl?.dispose(); stageRef.current = null; setStageReady(false); };
  }, [loaded]);

  // Never show 2 spiders at once: close any leftover floating overlay when entering Viewer,
  // and hide the built-in spider canvas while a floating overlay is active.
  useEffect(() => {
    const existing = document.getElementById('__spidey_overlay_root__') as (HTMLElement & { __spideyDestroy?: () => void }) | null;
    if (existing && typeof existing.__spideyDestroy === 'function') existing.__spideyDestroy();
    const onOverlay = (e: Event) => setOverlayActive(!!(e as CustomEvent<{ active?: boolean }>).detail?.active);
    window.addEventListener('spidey:overlay', onOverlay);
    return () => window.removeEventListener('spidey:overlay', onOverlay);
  }, []);

  useEffect(() => { stageRef.current?.setFpsEl(showFps ? fpsRef.current : null); }, [showFps, stageReady]);

  const konami = useRef(new Konami());
  const togglePanel = useCallback(() => updateSettings({ panelOpen: !getSettings().panelOpen }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const secret = konami.current.feed(e.key);
      if (secret === 'trigger') { stageRef.current?.startSwarm(); return; }
      if (secret === 'consumed') return;
      if (e.key === ' ') { e.preventDefault(); stageRef.current?.togglePause(); }
      else if (k === 'a') stageRef.current?.toggleAuto();
      else if (k === 'c') setClean((v) => !v);
      else if (e.key === 'Escape') { setClean(false); setShowExtract(false); }
      else if (k === 'h') togglePanel();
      else if (k === 'f') setShowFps((v) => !v);
      else if (k === 'b') updateSettings({ bugs: !getSettings().bugs });
      else if (k === 'l') updateSettings({ lantern: !getSettings().lantern });
      else if (k === 'w') updateSettings({ trail: !getSettings().trail });
      else if (k === 'm') updateSettings({ sound: !getSettings().sound });
      else if (k === 't') stageRef.current?.trick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePanel]);

  const handleClear = () => {
    stageRef.current?.clearMarks();
    setFlashKey((k) => k + 1);
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (clean || !stageRef.current || !viewportRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest('a, button, input')) return;
    const vr = viewportRef.current.getBoundingClientRect();
    if (e.altKey) { // Alt+click: wrap the paragraph in silk (or free it)
      const block = t.closest('[data-b]') as HTMLElement | null;
      if (block) { stageRef.current.cocoon(block, e.clientX, e.clientY); return; }
    }
    const word = t.closest('.w') as HTMLElement | null;
    let label = 'THWIP!';
    if (word) {
      stageRef.current.paintWord(word);
      const m = getSettings().marker;
      label = m === 'mix' ? 'THWIP!' : m.toUpperCase() + '!';
    }
    stageRef.current.thwipTo(e.clientX, e.clientY);
    const id = Date.now();
    setPop({ id, x: e.clientX - vr.left, y: e.clientY - vr.top, text: label });
    setTimeout(() => setPop((p) => (p?.id === id ? null : p)), 660);
  };

  const grant = async (origin: string) => {
    try {
      const ok = await chrome.permissions.request({ origins: [origin + '/*'] });
      if (ok) setAttempt((n) => n + 1);
    } catch { setFail({ title: 'Cannot ask for permission', message: 'Drop the file onto this page instead.', retry: false }); }
  };

  const toolbar = (
    <header className="toolbar">
      <button className="brand" onClick={() => open(null)} title="Back to Spidey start">
        <span className="brand-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <ellipse cx="12" cy="14" rx="3.4" ry="4.8" />
            <circle cx="12" cy="8" r="2.2" />
            <path d="M9 10 L4 7 L2 4 M9 12 L3 12 L1 9 M9 14 L3 16 L2 20 M15 10 L20 7 L22 4 M15 12 L21 12 L23 9 M15 14 L21 16 L22 20" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </svg>
        </span>
        <span className="brand-txt">SPIDEY</span>
      </button>
      <span className="idtag" title={sourceLabel(source)}>{sourceLabel(source)}</span>
      <span className="spacer" />
      {ui.paused && <span className="pill">PAUSED · Space</span>}
      <button className="z-btn tb" onClick={() => fileInput.current?.click()}>Open</button>
      <input ref={fileInput} type="file" hidden accept=".pdf,.pptx,.txt,.md,.markdown,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) open({ kind: 'file', file: f }); }} />
      <button className="z-btn tb tb-extract" onClick={() => setShowExtract(true)} title="Send your spider to another tab or local file">Extract spider</button>
      <button className={'z-btn tb' + (ui.auto ? ' on' : '')} onClick={() => stageRef.current?.toggleAuto()}>Auto crawl <kbd>A</kbd></button>
      <button className={'z-btn tb' + (clean ? ' on' : '')} onClick={() => setClean(true)}>Clean <kbd>C</kbd></button>
      <button className={'z-btn tb' + (settings.panelOpen ? ' on' : '')} onClick={togglePanel}>Panel <kbd>H</kbd></button>
    </header>
  );

  if (fail) return (
    <div className="app">
      {toolbar}
      <main className="z-card error">
        <h2>{fail.title}</h2>
        <p>{fail.message}</p>
        <div className="row">
          <button className="z-btn" onClick={() => open(null)}>Back</button>
          {fail.grant && <button className="z-btn on" onClick={() => grant(fail.grant!)}>Allow access</button>}
          {fail.retry && <button className="z-btn on" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
        </div>
      </main>
    </div>
  );

  const flat = loaded && loaded.type !== 'paper';
  return (
    <div className={'app' + (clean ? ' clean' : '')}>
      <Toasts />
      <svg className="deco-web deco-web-tl" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M0,0 L120,0 M0,0 L108,46 M0,0 L84,84 M0,0 L46,108 M0,0 L0,120" />
        <path d="M26,0 Q22,18 0,26 M52,0 Q42,36 0,52 M80,0 Q66,54 0,80 M108,0 Q90,74 0,108" />
      </svg>

      {toolbar}
      <div className="paper-body">
        <div className="viewport" ref={viewportRef}>
          <div className="scroller" ref={scrollerRef}>
            {!clean && loaded && (
              <div className="reader-bar">
                <div className="reader-tip">
                  <span className="badge-chip zap">TIP</span>
                  <span>Click to THWIP · Click any word to paint</span>
                </div>
                <div className="reader-bar-group">
                  {!flat && FONTS.map((f) => (
                    <button key={f.id} type="button" className={'z-btn mini-btn' + (settings.docFont === f.id ? ' on' : '')} onClick={() => updateSettings({ docFont: f.id })}>
                      {f.label}
                    </button>
                  ))}
                  {THEMES.map((t) => (
                    <button key={t.id} type="button" className={'z-btn mini-btn' + (settings.theme === t.id ? ' on' : '')} onClick={() => updateSettings({ theme: t.id })}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loaded?.type === 'paper'
              ? (
                <div className="page" data-docfont={settings.docFont} ref={pageRef} onClick={handlePageClick}>
                  <PaperDoc paper={loaded.paper} />
                  {flashKey > 0 && <div key={flashKey} className="wipe-flash"><span>CLEARED!</span></div>}
                </div>
              )
              : loaded ? <div className={'page stack ' + loaded.type} ref={pageRef} onClick={handlePageClick} /> : null}

            {busy && (
              <div className="page skeleton" aria-busy="true">
                <div className="sk sk-title" /><div className="sk sk-sub" />
                {Array.from({ length: 12 }, (_, i) => <div key={i} className="sk" style={{ width: i % 5 === 4 ? '55%' : '100%' }} />)}
              </div>
            )}
          </div>
          <canvas className="overlay" ref={canvasRef} style={overlayActive ? { visibility: 'hidden' } : undefined} />
          {pop && <div key={pop.id} className="thwip-pop" style={{ left: pop.x, top: pop.y }}>{pop.text}</div>}
          {flat && noText && !busy && <div className="notext">No selectable text found here (a scanned document?). The spider can still wander, but there is nothing to mark.</div>}
          <div className="fps" ref={fpsRef} hidden={!showFps} />
        </div>
        <Panel
          open={settings.panelOpen}
          paused={ui.paused}
          auto={ui.auto}
          stats={stats}
          onUndo={() => stageRef.current?.undoMarks(3)}
          onClear={handleClear}
          onTrick={() => stageRef.current?.trick()}
        />
      </div>

      {showExtract && <ExtractModal onClose={() => setShowExtract(false)} speed={settings.speed} />}
    </div>
  );
}
