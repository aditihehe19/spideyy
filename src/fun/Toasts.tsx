import { useEffect, useState } from 'react';
import { onProgressEvent } from './progress';

interface Toast { id: number; kicker: string; title: string; body?: string; tone: 'level' | 'badge' | 'streak' }

/** Comic-style notifications for level-ups, badges and streaks. */
export default function Toasts() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    let n = 0;
    const push = (t: Omit<Toast, 'id'>) => {
      const id = ++n;
      setItems((cur) => [...cur.slice(-2), { ...t, id }]);
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== id)), 4200);
    };
    return onProgressEvent((e) => {
      if (e.type === 'level') push({ tone: 'level', kicker: 'LEVEL UP!', title: `Level ${e.level}: ${e.title}`, body: e.unlocks.length ? `Unlocked: ${e.unlocks.join(', ')}` : undefined });
      else if (e.type === 'badge') push({ tone: 'badge', kicker: 'BADGE UNLOCKED', title: e.badge.name, body: e.badge.desc });
      else push({ tone: 'streak', kicker: 'STREAK!', title: `${e.days} days in a row`, body: 'Keep the web spinning.' });
    });
  }, []);
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          <b>{t.kicker}</b>
          <strong>{t.title}</strong>
          {t.body && <span>{t.body}</span>}
        </div>
      ))}
    </div>
  );
}
