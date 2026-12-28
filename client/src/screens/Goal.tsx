import { useState, type CSSProperties } from 'react';
import { GOAL_MAX, goalPace, goalYear, type Goal } from '@domain/goal.ts';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books, num, plural, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { useAct } from '../people/bits.tsx';
import { Icon } from '../ui/Icon.tsx';

// Цель на год: сколько прочитано, в темпе ли и как часто нужна книга
export function GoalCard({ g, onEdit }: { g: Goal | null; onEdit: () => void }) {
  if (!g) {
    return (
      <div className="list">
        <button onClick={onEdit}><Icon name="chart" /><span className="grow t16">{tr('Поставить цель на {0} год', goalYear(today()))}</span><Icon name="chevron" size={16} /></button>
      </div>
    );
  }
  const p = goalPace(g, today());
  const by = 'by' in p ? books(p.by) : '';
  const head = p.kind === 'reached' ? tr('Цель выполнена') : p.kind === 'soon' ? tr('Начнётся 1 января') : p.kind === 'even' ? tr('Идёшь по плану') : p.kind === 'ahead' ? tr('Опережаешь план: {0}', by) : tr('Отстаёшь от плана: {0}', by);
  return (
    <button className="card" onClick={onEdit}>
      <span className="row" style={{ alignItems: 'baseline' }}>
        <span className="serif t20 grow">{tr('Цель на {0} год', g.year)}</span>
        <span className="m">{tr('{0} из {1}', num(g.done), num(g.books))}</span>
      </span>
      <span className="pb" aria-hidden="true"><i style={{ width: `${Math.min(100, (g.done / g.books) * 100)}%` }} /></span>
      <span className="note">
        {head}
        {'left' in p && <>{'. '}{tr('Осталось {0}, по одной раз в {1}', books(p.left), `${p.everyDays} ${plural(p.everyDays, 'день', 'дня', 'дней')}`)}</>}
      </span>
    </button>
  );
}

const TOP = 60; // дальше ползунка только числом

export function GoalSheet({ g, onClose }: { g: Goal | null; onClose: () => void }) {
  const { busy, act } = useAct();
  const year = g?.year ?? goalYear(today());
  const [text, setText] = useState(String(g?.books ?? 12));
  const n = Math.min(GOAL_MAX, Number(text) || 0);
  const save = (v: number | null, done: string) => void act(() => api.setGoal(year, v), done).then((ok) => ok && onClose());
  useChrome({ back: onClose, main: { text: tr('Сохранить'), disabled: !n, progress: busy, onClick: () => save(n, tr('Цель сохранена')) } });
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={tr('Цель на {0} год', year)}>
        <div className="row">
          <h2 className="grow">{tr('Цель на {0} год', year)}</h2>
          <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <label className="center">
          <span className="note">{tr('Сколько книг хочешь прочитать')}</span>
          <input className="big" inputMode="numeric" value={text} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </label>
        <input type="range" className="slide" min={1} max={TOP} value={Math.min(TOP, Math.max(1, n))} aria-label={tr('Книг за год')} style={{ '--w': `${((Math.min(TOP, Math.max(1, n)) - 1) / (TOP - 1)) * 100}%` } as CSSProperties} onChange={(e) => setText(e.target.value)} />
        <p className="note center">{tr('Считаем книги с датой прочтения в {0} году', year)}</p>
        {g && <button className="link" disabled={busy} onClick={() => save(null, tr('Цель убрана'))}>{tr('Убрать цель')}</button>}
      </section>
    </>
  );
}
