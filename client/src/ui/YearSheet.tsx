import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Recap } from '../api/index.ts';
import { longDate, monthShort, MONTHS_NOM, today } from '../format.ts';
import { haptic } from '../tg.ts';
import { posterUrl } from './Poster.tsx';
import { tr } from '../i18n.ts';

// Весь год на одном листе: строка — месяц, место в строке — день, полоска — постер фильма.
// Проводишь пальцем и видишь день; выбранное в цвете, остальное гаснет.

type Log = Recap['log'];
export interface Focus { on: (e: Log[number]) => boolean; span?: { from: string; to: string } }

const daysIn = (year: number, m: number) => new Date(year, m + 1, 0).getDate();
const at = (iso: string) => ({ m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8)) });
const pct = (d: number) => `${(d / 31) * 100}%`;
export const dayMap = (log: Log) => {
  const m = new Map<string, Log>();
  for (const e of log) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return m;
};

// Отрезок дат по строкам-месяцам: [месяц, первый день, последний]
export function spanRows(year: number, from: string, to: string): [number, number, number][] {
  const [a, b] = [at(from), at(to)];
  return Array.from({ length: b.m - a.m + 1 }, (_, i) => [a.m + i, i === 0 ? a.d : 1, a.m + i === b.m ? b.d : daysIn(year, a.m + i)]);
}

export function YearSheet({ r, day, focus, onDay }: { r: Recap; day: string | null; focus: Focus | null; onDay: (d: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const days = dayMap(r.log);
  const dates = [...days.keys()];
  const now = today();
  // год ещё идёт: дней после сегодняшнего на листе нет
  const lived = (m: number) => {
    const month = `${r.year}-${String(m + 1).padStart(2, '0')}`;
    return month < now.slice(0, 7) ? daysIn(r.year, m) : month === now.slice(0, 7) ? Number(now.slice(8)) : 0;
  };

  // Полоска тоньше пальца: берём ближайший день с фильмом в той же строке
  function find(e: PointerEvent) {
    const b = box.current!.getBoundingClientRect();
    const m = Math.min(11, Math.max(0, Math.floor(((e.clientY - b.top) / b.height) * 12)));
    const d = ((e.clientX - b.left) / b.width) * 31 + 0.5;
    const near = dates.filter((x) => at(x).m === m).sort((x, y) => Math.abs(at(x).d - d) - Math.abs(at(y).d - d))[0];
    if (!near || near === day) return;
    haptic.select();
    onDay(near);
  }
  function key(e: KeyboardEvent) {
    const i = day ? dates.indexOf(day) : -1;
    const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: dates.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onDay(dates[Math.min(dates.length - 1, Math.max(0, next))]!);
  }
  const names = (d: string) => days.get(d)!.map((e) => r.works[e.id]!.title).join(', ');

  return (
    <div className="yr">
      <div className="yr-l" aria-hidden="true">{MONTHS_NOM.map((_, i) => <span key={i}>{monthShort(i)}</span>)}</div>
      <div
        ref={box}
        className="yr-f"
        data-dim={focus ? '' : undefined}
        role="slider"
        tabIndex={0}
        aria-label={tr('Год по дням')}
        aria-valuemin={1}
        aria-valuemax={dates.length}
        aria-valuenow={day ? dates.indexOf(day) + 1 : 1}
        aria-valuetext={day ? `${longDate(day)}: ${names(day)}` : tr('День не выбран')}
        onKeyDown={key}
        onPointerDown={(e) => find(e)}
        onPointerMove={(e) => (e.pointerType !== 'mouse' || e.buttons > 0) && find(e)}
      >
        {MONTHS_NOM.map((_, m) => <u key={m} style={{ width: pct(lived(m)) }} />)}
        {dates.map((d) => {
          const { m, d: n } = at(d);
          const list = days.get(d)!;
          return (
            <b key={d} data-day={day === d ? '' : undefined} style={{ '--m': m, left: pct(n - 1) } as CSSProperties}>
              {list.map((e, i) => {
                const src = posterUrl(r.works[e.id]!.poster, 'w92');
                return (
                  <i key={i} data-on={!focus || focus.on(e) ? '' : undefined}>
                    {src && <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={(x) => (x.currentTarget.hidden = true)} />}
                  </i>
                );
              })}
            </b>
          );
        })}
        {focus?.span && spanRows(r.year, focus.span.from, focus.span.to).map(([m, a, z]) => <s key={m} style={{ '--m': m, left: pct(a - 1), width: pct(z - a + 1) } as CSSProperties} />)}
      </div>
      <div className="yr-n" aria-hidden="true">{MONTHS_NOM.map((_, m) => <span key={m}>{r.log.filter((e) => at(e.date).m === m).length || ''}</span>)}</div>
    </div>
  );
}
