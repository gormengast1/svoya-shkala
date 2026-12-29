import { useState, type CSSProperties } from 'react';
import { GOAL_MAX, goalPace, goalYear, type Goal } from '@domain/goal.ts';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books, num, plural, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { useAct } from '../people/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';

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
        {'left' in p && <>{'. '}{p.everyDays === 1 ? tr('Осталось {0}, по одной в день', books(p.left)) : tr('Осталось {0}, по одной раз в {1}', books(p.left), `${p.everyDays} ${plural(p.everyDays, 'день', 'дня', 'дней')}`)}</>}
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
  const form = useMiss();
  const close = (ok: boolean) => ok && onClose();
  const save = () => form.need('n', n > 0, tr('Напиши число от 1 до {0}', GOAL_MAX)) && void act(() => api.setGoal(year, n), tr('Цель сохранена')).then(close);
  const drop = (was: number) => void act(() => api.setGoal(year, null), tr('Цель убрана'), () => api.setGoal(year, was)).then(close);
  const write = (t: string) => (form.ok(), setText(t));
  useChrome({ back: onClose, main: { text: tr('Сохранить цель'), progress: busy, onClick: save } });
  return (
    <Sheet label={tr('Цель на {0} год', year)} onClose={onClose}>
        <SheetHead title={tr('Цель на {0} год', year)} onClose={onClose} />
        <label className="center">
          <span className="note">{tr('Сколько книг хочешь прочитать')}</span>
          <input className="big" inputMode="numeric" value={text} onFocus={(e) => e.target.select()} onChange={(e) => write(e.target.value.replace(/\D/g, '').slice(0, 3))} {...form.bind('n')} />
          <Miss of={form} at="n" />
        </label>
        <input type="range" className="slide" min={1} max={TOP} value={Math.min(TOP, Math.max(1, n))} aria-label={tr('Книг за год')} style={{ '--w': `${((Math.min(TOP, Math.max(1, n)) - 1) / (TOP - 1)) * 100}%` } as CSSProperties} onChange={(e) => write(e.target.value)} />
        <p className="note center">{tr('Считаем книги с датой прочтения в {0} году', year)}</p>
        {g && <button className="link" disabled={busy} onClick={() => drop(g.books)}>{tr('Убрать цель')}</button>}
    </Sheet>
  );
}
