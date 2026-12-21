import { useRef, useState, useSyncExternalStore } from 'react';
import { parseArxivId } from '../shared/arxiv';
import type { Source } from './load';
import { getSettings, subscribeSettings, updateSettings, type ThemeMode } from './settings';
import { hasChromeExtension, takeSpiderToTab } from './ExtractModal';

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'blend', label: 'Zine Blend' },
  { id: 'decker', label: 'Retro Decker' },
  { id: 'widgets', label: 'Spidey Widgets' },
];

export default function StartPage({ open }: { open: (s: Source) => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings);
  const [mode, setMode] = useState<'bring' | 'take'>('bring');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [over, setOver] = useState(false);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  const [extractMsg, setExtractMsg] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = (raw: string) => {
    const id = parseArxivId(raw);
    if (!raw.trim() || !id) {
      setError(!raw.trim() ? 'Paste an arXiv link or ID first (e.g. 1706.03762).' : 'That is not an arXiv link. To open a file, drop it above.');
      setShake(false);
      requestAnimationFrame(() => setShake(true));
      return;
    }
    open({ kind: 'arxiv', id: id.full });
  };

  const onHeroMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(-5, Math.min(5, ((e.clientX - r.left) / r.width - 0.32) * 14));
    const y = Math.max(-4, Math.min(4, ((e.clientY - r.top) / r.height - 0.5) * 12));
    setEyeOffset({ x, y });
  };

  const handleLaunchTab = async () => {
    const res = await takeSpiderToTab();
    setExtractMsg(res.message);
  };

  return (
    <div className="start-shell">
      {/* Decorative stars & web */}
      <svg className="deco-star deco-star-tr" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
        <polygon points="50,4 62,36 96,36 68,57 79,92 50,70 21,92 32,57 4,36 38,36" />
      </svg>
      <svg className="deco-star deco-star-bl" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
        <polygon points="50,4 62,36 96,36 68,57 79,92 50,70 21,92 32,57 4,36 38,36" />
      </svg>
      <svg className="deco-web deco-web-tl" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M0,0 L120,0 M0,0 L108,46 M0,0 L84,84 M0,0 L46,108 M0,0 L0,120" />
        <path d="M26,0 Q22,18 0,26 M52,0 Q42,36 0,52 M80,0 Q66,54 0,80 M108,0 Q90,74 0,108" />
      </svg>

      {/* Top Style Strip */}
      <header className="start-top">
        <span className="brand">
          <span className="brand-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <ellipse cx="12" cy="14" rx="3.4" ry="4.8" />
              <circle cx="12" cy="8" r="2.2" />
              <path d="M9 10 L4 7 L2 4 M9 12 L3 12 L1 9 M9 14 L3 16 L2 20 M15 10 L20 7 L22 4 M15 12 L21 12 L23 9 M15 14 L21 16 L22 20" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-txt">SPIDEY</span>
        </span>

        <div className="theme-strip">
          <span className="lbl">Style:</span>
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={'z-btn theme-pill' + (settings.theme === t.id ? ' on' : '')}
              onClick={() => updateSettings({ theme: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="start">
        {/* Hero Crimson Card with mouse-tracking Spidey mask */}
        <section className="z-card-red hero-card" onMouseMove={onHeroMove} onMouseLeave={() => setEyeOffset({ x: 0, y: 0 })}>
          <svg className="hero-spider" viewBox="0 0 36 36" fill="none" stroke="#14110f" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <ellipse cx="18" cy="20" rx="4.5" ry="6.5" fill="#14110f" />
            <circle cx="18" cy="11" r="3" fill="#14110f" />
            <path d="M13 13 L6 8 L3 12 M13 17 L4 18 L2 23 M13 21 L6 26 L5 32 M23 13 L30 8 L33 12 M23 17 L32 18 L34 23 M23 21 L30 26 L31 32" />
          </svg>
          <svg className="zap-pulse hero-zap-1" viewBox="0 0 60 40" fill="none" stroke="var(--zap)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="4,32 18,10 26,24 42,6 54,18" />
          </svg>
          <svg className="zap-pulse hero-zap-2" style={{ animationDelay: '0.6s' }} viewBox="0 0 60 40" fill="none" stroke="var(--zap)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="6,10 22,28 34,12 52,30" />
          </svg>

          <div className="hero-inner">
            <svg viewBox="0 0 140 140" className="hero-mask" aria-hidden="true">
              <ellipse cx="70" cy="70" rx="46" ry="54" fill="#d92624" stroke="#14110f" strokeWidth="4" />
              <g stroke="#14110f" strokeWidth="1.8" fill="none" opacity="0.72">
                <path d="M70 16 L70 124 M30 48 L110 92 M110 48 L30 92 M24 72 L116 72 M42 26 L98 114 M98 26 L42 114" />
                <ellipse cx="70" cy="72" rx="18" ry="20" />
                <ellipse cx="70" cy="72" rx="33" ry="37" />
              </g>
              <g style={{ transform: `translate(${eyeOffset.x}px, ${eyeOffset.y}px)`, transition: 'transform 80ms ease-out' }}>
                <path d="M32 62 C38 46, 56 44, 62 64 C58 76, 40 78, 32 62 Z" fill="#fffaf0" stroke="#14110f" strokeWidth="4.5" strokeLinejoin="round" />
                <path d="M108 62 C102 46, 84 44, 78 64 C82 76, 100 78, 108 62 Z" fill="#fffaf0" stroke="#14110f" strokeWidth="4.5" strokeLinejoin="round" />
                <path d="M40 58 C44 52, 50 51, 54 57" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" fill="none" />
                <path d="M100 58 C96 52, 90 51, 86 57" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" fill="none" />
              </g>
            </svg>

            <div>
              <span className="hero-badge">Spider-Powered Reader</span>
              <h1 className="spidey-wordmark">SPIDEY</h1>
              <p className="hero-sub">Drop a PDF, slide deck, or arXiv paper and watch your spider crawl over the text and highlight words as you read.</p>
            </div>
          </div>
        </section>

        {/* 2-Way Mode Choice */}
        <div className="mode-toggle">
          <button type="button" className={'z-btn mode-btn' + (mode === 'bring' ? ' on' : '')} onClick={() => setMode('bring')}>
            <span className="mode-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
            </span>
            <span>
              <span className="mode-title">Bring File Here</span>
              <span className="mode-sub">Upload PDF, .pptx, .md, or arXiv</span>
            </span>
          </button>

          <button type="button" className={'z-btn mode-btn' + (mode === 'take' ? ' on' : '')} onClick={() => setMode('take')}>
            <span className="mode-ico alt" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 4h6v6M20 4l-9 9M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
              </svg>
            </span>
            <span>
              <span className="mode-title">Take Spider There</span>
              <span className="mode-sub">Extract to your PDF, PPT, or tab</span>
            </span>
          </button>
        </div>

        {mode === 'bring' ? (
          <div className="mode-pane">
            <div className="bring-grid">
              <div
                className={'z-card drop' + (over ? ' over' : '')}
                onDragEnter={() => setOver(true)}
                onDragLeave={() => setOver(false)}
                onDrop={() => setOver(false)}
                onClick={() => input.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') input.current?.click(); }}
              >
                <svg className="drop-arc" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M-10,48 Q200,-18 410,42" fill="none" stroke="var(--crimson)" strokeWidth="2" opacity="0.55" />
                  <circle cx="205" cy="14" r="4" fill="var(--crimson)" />
                </svg>

                <div className="swing-bob" style={{ marginBottom: 6 }}>
                  <svg width="38" height="46" viewBox="0 0 38 46" aria-hidden="true">
                    <line x1="19" y1="0" x2="19" y2="20" stroke="#181614" strokeWidth="1.3" opacity="0.6" />
                    <path d="M16 24 L9 18 L5 13 M15 27 L6 26 L3 23 M15 30 L6 33 L4 38 M16 33 L10 39 L8 44 M22 24 L29 18 L33 13 M23 27 L32 26 L35 23 M23 30 L32 33 L34 38 M22 33 L28 39 L30 44" stroke="#5b5b5b" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    <ellipse cx="19" cy="31" rx="4.2" ry="6.2" fill="#141415" />
                    <ellipse cx="19" cy="23" rx="2.6" ry="2.2" fill="#141415" />
                    <ellipse cx="17.5" cy="29" rx="1.4" ry="2.2" fill="rgba(255,255,255,0.28)" />
                  </svg>
                </div>
                <div className="drop-big">{over ? 'Release to open!' : 'Drop a file here'}</div>
                <div className="drop-small">PDF, PowerPoint (.pptx), text or Markdown · <u>choose a file</u></div>
                <input
                  ref={input}
                  type="file"
                  hidden
                  accept=".pdf,.pptx,.txt,.md,.markdown,application/pdf"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) open({ kind: 'file', file: f }); }}
                />
              </div>

              <div className="z-card sample-card">
                <div className="sample-head">
                  <span>Quick Try</span>
                  <span>Ready</span>
                </div>
                <button type="button" className="z-btn sample-btn" onClick={() => open({ kind: 'arxiv', id: '1706.03762' })}>
                  <span>1706.03762 (Attention)</span><span className="arr">→</span>
                </button>
                <button type="button" className="z-btn sample-btn" onClick={() => input.current?.click()}>
                  <span>Open Local PDF / PPT</span><span className="arr">→</span>
                </button>
                <button type="button" className="z-btn sample-btn" onClick={() => open({ kind: 'arxiv', id: '2305.10601' })}>
                  <span>2305.10601 (arXiv)</span><span className="arr">→</span>
                </button>
              </div>
            </div>

            <div className="or-line">Or paste an arXiv link / ID</div>
            <form className="start-form" onSubmit={(e) => { e.preventDefault(); submit(value); }}>
              <input
                spellCheck={false}
                className={'z-card' + (error ? ' bad' : '') + (shake ? ' shake-err' : '')}
                value={value}
                placeholder="e.g. 1706.03762 or arxiv.org/abs/2305.10601"
                onChange={(e) => { setValue(e.target.value); setError(null); setShake(false); }}
              />
              <button type="submit" className="z-btn on">Open →</button>
            </form>
            <div className="start-error">{error}</div>
          </div>
        ) : (
          <div className="mode-pane">
            <div className="take-grid">
              <div className="z-card take-card">
                <div>
                  <div className="take-top">
                    <span className="badge-chip zap">Ready</span>
                    <span>Chrome Tab</span>
                  </div>
                  <h3>Pop Out on Any Tab</h3>
                  <p>Put the glossy-black spider and a floating mini-dock right onto any webpage or online article. Click the toolbar icon on that page. No upload needed.</p>
                </div>
                <button type="button" className="z-btn on take-btn" onClick={handleLaunchTab}>
                  {hasChromeExtension() ? 'How it works →' : 'Launch Floating Spider →'}
                </button>
              </div>

              <div className="z-card take-card">
                <div>
                  <div className="take-top">
                    <span className="badge-chip cyan">No Upload</span>
                    <span>file://</span>
                  </div>
                  <h3>Local PDF / PPT Tab</h3>
                  <p>Open any PDF, <code>.pptx</code>, or <code>.md</code> straight in Chrome, then click the Spidey icon to attach right there.</p>
                </div>
                <div className="take-note">
                  1. Enable <i>Allow access to file URLs</i><br />
                  2. Right-click → <b>Send Spidey here</b>
                </div>
              </div>

              <div className="z-card take-card">
                <div>
                  <div className="take-top">
                    <span className="badge-chip zap">Ready</span>
                    <span>OS App</span>
                  </div>
                  <h3>Desktop Roamer</h3>
                  <p>Real transparent, always-on-top Windows spider with click-through mode for PowerPoint, Acrobat, Notion &amp; more.</p>
                </div>
                <div className="take-note">
                  Double-click <code>desktop\Start Spidey Roamer.bat</code><br />
                  Hotkeys: <b>Ctrl+Alt+P</b> pause · <b>M</b> mark · <b>Q</b> quit
                </div>
              </div>
            </div>
            {extractMsg && <div className="modal-status" style={{ textAlign: 'center' }}>{extractMsg}</div>}
          </div>
        )}
      </main>
    </div>
  );
}
