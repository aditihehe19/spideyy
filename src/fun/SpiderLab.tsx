import { useSyncExternalStore } from 'react';
import { getSettings, subscribeSettings, updateSettings } from '../settings';
import { BADGES, getProgress, levelOf, subscribeProgress, titleOf, xpAt } from './progress';
import { ACCESSORIES, SKINS, isUnlocked } from './skins';

/** Everything playful in one panel section: level, skins, accessories, toys and badges. */
export default function SpiderLab({ onTrick }: { onTrick: () => void }) {
  const s = useSyncExternalStore(subscribeSettings, getSettings);
  const p = useSyncExternalStore(subscribeProgress, getProgress);
  const level = levelOf(p.xp);
  const lo = xpAt(level), hi = xpAt(level + 1);
  const pct = Math.max(0, Math.min(100, ((p.xp - lo) / (hi - lo)) * 100));
  const earned = BADGES.filter((b) => p.badges[b.id]).length;
  const fill = (v: number) => ({ '--p': `${v * 100}%` }) as React.CSSProperties;

  return (
    <div className="lab">
      <div className="z-card lab-level">
        <div className="lab-level-top">
          <span className="lab-lv">LV {level}</span>
          <span className="lab-title">{titleOf(level)}</span>
          {p.streak > 1 && <span className="badge-chip zap" title="Days in a row">{p.streak}-day streak</span>}
        </div>
        <div className="xp-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Experience to next level">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="lab-xp"><span>{Math.floor(p.xp)} XP</span><span>next level at {hi}</span></div>
        <div className="lab-totals">
          <span><b>{p.marks}</b> marks</span><span><b>{p.flies}</b> flies</span><span><b>{p.thwips}</b> thwips</span>
        </div>
      </div>

      <div className="panel-sec-head"><span>Skin</span></div>
      <div className="lab-grid">
        {SKINS.map((k) => {
          const ok = isUnlocked(level, k);
          return (
            <button key={k.id} type="button" disabled={!ok} className={'lab-chip' + (s.skin === k.id ? ' active' : '')}
              onClick={() => updateSettings({ skin: k.id })} title={ok ? k.name : `Unlocks at level ${k.level}`}>
              <i className="lab-dot" style={{ background: k.chip }} />
              <span>{k.name}</span>
              {!ok && <em>LV {k.level}</em>}
            </button>
          );
        })}
      </div>

      <div className="panel-sec-head"><span>Accessory</span></div>
      <div className="lab-grid">
        {ACCESSORIES.map((a) => {
          const ok = isUnlocked(level, a);
          return (
            <button key={a.id} type="button" disabled={!ok} className={'lab-chip' + (s.accessory === a.id ? ' active' : '')}
              onClick={() => updateSettings({ accessory: a.id })} title={ok ? a.name : `Unlocks at level ${a.level}`}>
              <span>{a.name}</span>
              {!ok && <em>LV {a.level}</em>}
            </button>
          );
        })}
      </div>

      <div className="panel-sec-head"><span>Toys</span></div>
      <div className="z-card settings-card lab-toys">
        <label className="check"><input type="checkbox" checked={s.bugs} onChange={(e) => updateSettings({ bugs: e.target.checked })} />
          <span>Bugs <kbd>B</kbd><em>flies buzz around; hold still and the spider hunts them</em></span></label>
        <label className="check"><input type="checkbox" checked={s.lantern} onChange={(e) => updateSettings({ lantern: e.target.checked })} />
          <span>Lantern <kbd>L</kbd><em>lights out, the spider carries the light</em></span></label>
        <label className="check"><input type="checkbox" checked={s.trail} onChange={(e) => updateSettings({ trail: e.target.checked })} />
          <span>Silk trail <kbd>W</kbd><em>a faint thread follows its path</em></span></label>
        <label className="check"><input type="checkbox" checked={s.sound} onChange={(e) => updateSettings({ sound: e.target.checked })} />
          <span>Sound <kbd>M</kbd><em>footsteps, squeaks and thwips (synthesized)</em></span></label>
        <label className="slider lab-vol">
          <span>Volume <em>{Math.round(s.volume * 100)}</em></span>
          <input type="range" min={0} max={1} step={0.01} value={s.volume} style={fill(s.volume)} disabled={!s.sound}
            onChange={(e) => updateSettings({ volume: +e.target.value })} />
        </label>
        <button type="button" className="z-btn lab-trick" onClick={onTrick}><strong>DO A TRICK!</strong><kbd>T</kbd></button>
      </div>

      <div className="panel-sec-head"><span>Badges</span><span className="panel-sec-pill">{earned} / {BADGES.length}</span></div>
      <div className="lab-badges">
        {BADGES.map((b) => {
          const got = !!p.badges[b.id];
          return (
            <div key={b.id} className={'lab-badge' + (got ? ' got' : '')} title={`${b.name}: ${b.desc}`}>
              <i>{got ? '★' : '?'}</i>
              <span>{got ? b.name : b.desc}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
