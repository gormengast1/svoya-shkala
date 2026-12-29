import { useState, type CSSProperties } from 'react';
import type { MyBook } from '../api/index.ts';
import { groupBy, longDate, MONTHS_NOM, today, WEEK, weekday } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { useNav } from '../nav.tsx';
import { Actions } from '../ui/Actions.tsx';
import { Turn } from '../ui/Bits.tsx';
import { Poster } from '../ui/Poster.tsx';
import { barOf, barsOf } from './spine.ts';

const shift = (month: string, d: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(y, m - 1 + d, 1);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
};

// Месяц чтения: обложка в день, когда дочитал, полоса — дни, пока читал
export function BookMonth({ all }: { all: MyBook[] }) {
  const nav = useNav();
  const [picked, setPicked] = useParam<string>('month', '');
  const [day, setDay] = useState<string | null>(null);
  const now = today();
  const ends = groupBy(all.flatMap((b) => (b.dones ?? []).map((d) => ({ b, d }))), (x) => x.d);
  const reading = all.some((b) => b.status === 'in_progress' && b.began);
  const known = [...ends.keys(), ...all.flatMap((b) => b.began ?? []), ...(reading ? [now] : [])].filter((d) => d <= now).map((d) => d.slice(0, 7)).sort();
  if (!known.length) return null;
  const month = known.includes(picked) || (/^\d{4}-(0[1-9]|1[0-2])$/.test(picked) && picked > known[0]! && picked <= now.slice(0, 7)) ? picked : known.at(-1)!;
  const go = (d: number) => setPicked(shift(month, d));
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lead = weekday(`${month}-01`);
  const last = new Date(y, m, 0).getDate();
  const iso = (n: number) => `${month}-${String(n).padStart(2, '0')}`;
  const bars = barsOf(all, month, now);
  const open = (d: string) => {
    const list = ends.get(d)!;
    if (list.length === 1) nav.push({ name: 'book', id: list[0]!.b.id });
    else setDay(d);
  };

  return (
    <>
      <Turn ruled title={`${MONTHS_NOM[m - 1]} ${y}`} onPrev={month > known[0]! ? () => go(-1) : null} onNext={month < now.slice(0, 7) ? () => go(1) : null} prev={tr('Предыдущий месяц')} next={tr('Следующий месяц')} />
      <div className="bm">
        <div className="bm-w">{WEEK.map((w) => <small key={w}>{w}</small>)}</div>
        {Array.from({ length: Math.ceil((lead + last) / 7) }, (_, w) => {
          const first = Math.max(1, w * 7 - lead + 1);
          const end = Math.min(last, w * 7 - lead + 7);
          const col = (n: number) => ((n + lead - 1) % 7) + 1;
          return (
            <div className="bm-w" key={w}>
              {bars.filter((x) => x.from <= iso(end) && x.to >= iso(first)).map((x) => {
                const a = x.from < iso(first) ? first : Number(x.from.slice(8));
                const z = x.to > iso(end) ? end : Number(x.to.slice(8));
                return <i key={x.b.id} aria-hidden="true" data-from={x.from === iso(a) || undefined} data-to={x.to === iso(z) || undefined} style={{ gridColumn: `${col(a)} / ${col(z) + 1}`, '--lane': x.lane, background: `#${barOf(x.b)}` } as CSSProperties} />;
              })}
              {Array.from({ length: end - first + 1 }, (_, k) => {
                const d = iso(first + k);
                const done = ends.get(d);
                const style = { gridColumn: col(first + k) };
                const n = <b className={d === now ? 'now' : undefined}>{first + k}</b>;
                if (!done) return <span className="bm-d" key={d} style={style}>{n}</span>;
                const b = done[0]!.b;
                return (
                  <button className="bm-d" key={d} style={style} aria-label={`${longDate(d)}: ${done.map((x) => x.b.title).join(', ')}`} onClick={() => open(d)}>
                    {n}
                    <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={36} />
                    {done.length > 1 && <em>{done.length}</em>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      {day && <Actions title={longDate(day)} onClose={() => setDay(null)} items={ends.get(day)!.map(({ b }) => ({ text: b.title, icon: 'book', onClick: () => (setDay(null), nav.push({ name: 'book', id: b.id })) }))} />}
    </>
  );
}
