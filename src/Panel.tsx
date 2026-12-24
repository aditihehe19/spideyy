import { useSyncExternalStore } from 'react';
import SpiderPreview from './spider/SpiderPreview';
import SpiderLab from './fun/SpiderLab';
import type { MarkStats } from './marks/MarkEngine';
import { getSettings, subscribeSettings, updateSettings, type MarkerMode } from './settings';

const MARKERS: { id: MarkerMode; label: string; color: string; isMix?: boolean }[] = [
  { id: 'mix', label: 'MIX ALL', color: 'var(--ink)', isMix: true },
  { id: 'pink', label: 'pink', color: 'var(--pink)' },
  { id: 'cyan', label: 'cyan', color: 'var(--cyan)' },
  { id: 'yellow', label: 'yellow', color: 'var(--zap)' },
  { id: 'orange', label: 'orange', color: 'var(--orange)' },
];

const MARKER_NAMES: Record<MarkerMode, string> = {
  mix: 'Mix All',
  pink: 'Pink',
  cyan: 'Cyan',
  yellow: 'Yellow',
  orange: 'Orange',
};

export default function Panel({
  open,
  paused,
  auto,
  stats,
  onUndo,
  onClear,
  onTrick,
}: {
  open: boolean;
  paused: boolean;
  auto: boolean;
  stats: MarkStats;
  onUndo: () => void;
  onClear: () => void;
  onTrick: () => void;
}) {
  const s = useSyncExternalStore(subscribeSettings, getSettings);
  const fill = (v: number, a: number, b: number) => ({ '--p': `${((v - a) / (b - a)) * 100}%` }) as React.CSSProperties;
  const pct = stats.total ? Math.round((stats.marked / stats.total) * 100) : 0;

  return (
    <aside className={'panel' + (open ? '' : ' closed')}>
      <div className="panel-inner">
        <div className="z-card cam-card">
          <div className="cam-head">
            <span>Spider Cam</span>
            <span className="cam-state">{paused ? 'PAUSED' : auto ? 'AUTO' : 'FOLLOW'}</span>
          </div>
          <SpiderPreview active={open} />
          <div className="cam-stats">
            <span>Highlighted</span>
            <em>{stats.marked} / {stats.total} ({pct}%)</em>
          </div>
        </div>

        <div>
          <div className="panel-sec-head">
            <span>Marker Rack</span>
            <span className="panel-sec-pill">{MARKER_NAMES[s.marker]}</span>
          </div>
          <div className="marker-rack">
            {MARKERS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={'marker-btn' + (s.marker === m.id ? ' active' : '')}
                onClick={() => updateSettings({ marker: m.id })}
                title={m.isMix ? 'Spider randomly picks comic highlight colors' : `Highlight words in ${m.label}`}
              >
                <span className="marker-nib" style={{ background: m.color }} />
                <span className="marker-body">
                  {m.isMix ? (
                    <>
                      <span>{m.label}</span>
                      <span className="mix-dots">
                        <i style={{ background: 'var(--cyan)' }} />
                        <i style={{ background: 'var(--pink)' }} />
                        <i style={{ background: 'var(--zap)' }} />
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="marker-tag">{m.label}</span>
                      <span className="marker-count">{stats.counts[m.id as 'pink' | 'cyan' | 'yellow' | 'orange']}</span>
                    </>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="z-card settings-card">
          <label className="slider">
            <span>Crawl Speed <em>{Math.round(s.speed * 100)}</em></span>
            <input type="range" min={0} max={1} step={0.01} value={s.speed} style={fill(s.speed, 0, 1)} onChange={(e) => updateSettings({ speed: +e.target.value })} />
          </label>
          <label className="slider">
            <span>Mark Density <em>{Math.round(s.density * 100)}%</em></span>
            <input type="range" min={0.1} max={0.9} step={0.01} value={s.density} style={fill(s.density, 0.1, 0.9)} onChange={(e) => updateSettings({ density: +e.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={s.calm} onChange={(e) => updateSettings({ calm: e.target.checked })} />
            <span>Calm motion <em>no pops or flashes</em></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.accessible} onChange={(e) => updateSettings({ accessible: e.target.checked })} />
            <span>Colour-blind-safe marks <em>safe colours + patterns</em></span>
          </label>
        </div>

        <div className="action-row">
          <button type="button" className="z-btn-dark sticker-btn" onClick={onUndo}>
            <strong>OOPS!</strong>
            <small>Undo 3</small>
          </button>
          <button type="button" className="z-btn sticker-btn danger" onClick={onClear}>
            <strong>OBLITERATE!</strong>
            <small>Clear all</small>
          </button>
        </div>

        <SpiderLab onTrick={onTrick} />

        <div>
          <div className="keys-head">Shortcuts</div>
          <ul className="keys">
            <li><span>Pause or resume</span><kbd>Space</kbd></li>
            <li><span>Auto crawl</span><kbd>A</kbd></li>
            <li><span>Clean mode (Esc exits)</span><kbd>C</kbd></li>
            <li><span>Hide or show panel</span><kbd>H</kbd></li>
            <li><span>Show frame rate</span><kbd>F</kbd></li>
            <li><span>Bugs on or off</span><kbd>B</kbd></li>
            <li><span>Lantern</span><kbd>L</kbd></li>
            <li><span>Silk trail</span><kbd>W</kbd></li>
            <li><span>Sound</span><kbd>M</kbd></li>
            <li><span>Do a trick</span><kbd>T</kbd></li>
            <li><span>Wrap or free a paragraph</span><kbd>Alt+click</kbd></li>
          </ul>
        </div>
      </div>
    </aside>
  );
}
