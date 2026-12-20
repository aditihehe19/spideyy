import { useSyncExternalStore } from 'react';
import SpiderPreview from './spider/SpiderPreview';
import { getSettings, subscribeSettings, updateSettings } from './settings';

export default function Panel({ open, onClear }: { open: boolean; onClear: () => void }) {
  const s = useSyncExternalStore(subscribeSettings, getSettings);
  const fill = (v: number, a: number, b: number) => ({ '--p': `${((v - a) / (b - a)) * 100}%` }) as React.CSSProperties;
  return (
    <aside className={'panel' + (open ? '' : ' closed')}>
      <div className="panel-inner">
        <h3>Spider</h3>
        <div className="card">
          <SpiderPreview active={open} />
          <p><b>Spider.</b> Long-legged crawler. Marks every word it walks over.</p>
        </div>
        <h3>Settings</h3>
        <label className="slider">
          <span>Speed <em>{Math.round(s.speed * 100)}</em></span>
          <input type="range" min={0} max={1} step={0.01} value={s.speed} style={fill(s.speed, 0, 1)} onChange={(e) => updateSettings({ speed: +e.target.value })} />
        </label>
        <label className="slider">
          <span>Highlight density <em>{Math.round(s.density * 100)}%</em></span>
          <input type="range" min={0.1} max={0.9} step={0.01} value={s.density} style={fill(s.density, 0.1, 0.9)} onChange={(e) => updateSettings({ density: +e.target.value })} />
        </label>
        <button className="clear" onClick={onClear}>Clear marks</button>
        <h3>Keys</h3>
        <ul className="keys">
          <li><kbd>Space</kbd> Pause or resume following</li>
          <li><kbd>A</kbd> Auto crawl</li>
          <li><kbd>C</kbd> Clean mode (<kbd>Esc</kbd> exits)</li>
          <li><kbd>H</kbd> Hide or show this panel</li>
          <li><kbd>F</kbd> Show frame rate</li>
        </ul>
      </div>
    </aside>
  );
}
