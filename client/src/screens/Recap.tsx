import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, longDate, MONTHS_NOM, num, plural, rating } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Grid } from '../ui/Grid.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';

export function Recap({ year }: { year: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.recap(year), [year]);
  const r = d.data;

  if (d.error && !r) return <main className="screen"><ErrorBox error={d.error} retry={d.reload} /></main>;
  if (!r) return <main className="screen"><Skeleton rows={5} /></main>;

  const max = Math.max(1, ...r.byMonth);
  return (
    <main className="screen recap">
      <header className="titlecard">
        <p>Итоги {year}</p>
        <strong>{num(r.films)}</strong>
        <p>{plural(r.films, 'фильм', 'фильма', 'фильмов')}</p>
      </header>
      {r.films === 0 ? (
        <Empty title="В этом году записей нет"><p>Запиши фильм, и итоги соберутся сами</p></Empty>
      ) : (
        <>
          <div className="nums">
            <Num n={r.average == null ? '—' : rating(Math.round(r.average * 10) / 10)} label="средняя" />
            {r.hours > 0 && <Num n={num(r.hours)} label={plural(r.hours, 'час', 'часа', 'часов')} />}
            {r.inCinema > 0 && <Num n={num(r.inCinema)} label="в зале" />}
            <Num n={num(r.rewatches)} label={plural(r.rewatches, 'пересмотр', 'пересмотра', 'пересмотров')} />
          </div>
          {r.topRated.length > 0 && (
            <section className="section">
              <h2>Лучшие</h2>
              <Grid items={r.topRated.slice(0, 8).map((t) => ({ ...t, id: t.workId, year: null }))} />
            </section>
          )}
          <section className="section">
            <h2>По месяцам</h2>
            <div className="bars" style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}>
              {r.byMonth.map((n, i) => (
                <span key={i} data-on={n === max ? '' : undefined} role="img" aria-label={`${MONTHS_NOM[i]}: ${n}`}>
                  {n > 0 && <em aria-hidden="true">{n}</em>}
                  <i style={{ height: Math.round((n / max) * 72) }} />
                  <span aria-hidden="true">{MONTHS_NOM[i]!.slice(0, 1)}</span>
                </span>
              ))}
            </div>
          </section>
          {r.genres.length > 0 && <Top title="Жанры" rows={r.genres.map((g) => [g.name, g.n])} />}
          {r.countries.length > 0 && <Top title="Страны" rows={r.countries.map((c) => [country(c.code), c.n])} />}
          {r.busiestDay && r.busiestDay.n > 1 && (
            <p className="center">
              Больше всего за день: {r.busiestDay.n} {plural(r.busiestDay.n, 'фильм', 'фильма', 'фильмов')}, {longDate(r.busiestDay.date)}
            </p>
          )}
        </>
      )}
    </main>
  );
}

function Num({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <strong>{n}</strong>
      <span className="note">{label}</span>
    </div>
  );
}

function Top({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section>
      <h2>{title}</h2>
      {rows.map(([name, n]) => (
        <div key={name} className="item">
          <span className="grow">{name}</span>
          <span className="note">{n}</span>
        </div>
      ))}
    </section>
  );
}
