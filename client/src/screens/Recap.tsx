import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, longDate, MONTHS_NOM, num, plural, rating } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';

export function Recap({ year }: { year: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.recap(year), [year]);
  const r = d.data;

  if (d.error && !r) return <main className="screen"><ErrorBox error={d.error} retry={d.reload} /></main>;
  if (!r) return <main className="screen"><Skeleton rows={5} /></main>;

  const max = Math.max(1, ...r.byMonth);
  // выделяем месяц, только если он один лучший
  const top = Math.max(...r.byMonth);
  const best = r.byMonth.filter((n) => n === top).length === 1 ? r.byMonth.indexOf(top) : -1;

  return (
    <main className="screen">
      <div className="col" style={{ gap: 4 }}>
        <span className="lb">Год в кино</span>
        <h1 className="D h1" style={{ fontSize: 44, lineHeight: '44px' }}>Итоги {year}</h1>
      </div>

      {r.films === 0 ? (
        <Empty title="В этом году записей нет">
          <p className="t2 sm">Записывай фильмы или перенеси историю из Letterboxd — итоги соберутся сами</p>
        </Empty>
      ) : (
        <>
          <section className="card card-ink" style={{ background: 'var(--butter)', color: 'var(--on)' }}>
            <span className="D num" style={{ fontSize: 64, lineHeight: '60px' }}>{num(r.films)}</span>
            <span>{plural(r.films, 'фильм', 'фильма', 'фильмов')} · {num(r.hours)} {plural(r.hours, 'час', 'часа', 'часов')} на экране</span>
          </section>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Stat n={r.average == null ? '—' : rating(r.average)} label="средняя оценка" />
            <Stat n={num(r.inCinema)} label={`${plural(r.inCinema, 'раз', 'раза', 'раз')} в зале`} />
            <Stat n={num(r.rewatches)} label={plural(r.rewatches, 'пересмотр', 'пересмотра', 'пересмотров')} />
            <Stat n={num(r.entries)} label={plural(r.entries, 'запись', 'записи', 'записей')} />
          </div>

          <section className="section">
            <div className="between">
              <h2 className="lb">По месяцам</h2>
              {best >= 0 && <span className="sm t3">больше всего — {MONTHS_NOM[best]!.toLowerCase()}</span>}
            </div>
            <div
              role="img"
              aria-label={`Фильмов по месяцам: ${r.byMonth.map((n, i) => `${MONTHS_NOM[i]} ${n}`).join(', ')}`}
              style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 96 }}
            >
              {r.byMonth.map((n, i) => (
                <div key={i} className="col grow" style={{ alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                  <div
                    style={{
                      width: '100%',
                      height: `${Math.max(4, (n / max) * 72)}px`,
                      borderRadius: 4,
                      background: i === best ? 'var(--tomato)' : 'var(--raised)',
                      border: i === best ? '1.5px solid var(--ink)' : 'none',
                    }}
                  />
                  <span className="sm t3" style={{ fontSize: 10 }}>{MONTHS_NOM[i]!.slice(0, 1)}</span>
                </div>
              ))}
            </div>
          </section>

          {r.topRated.length > 0 && (
            <section className="section">
              <h2 className="lb">Лучшие</h2>
              <div className="rail">
                {r.topRated.map((t) => (
                  <button
                    key={t.workId}
                    className="col"
                    onClick={() => nav.push({ name: 'film', id: t.workId })}
                    style={{ gap: 4, width: 82, border: 0, padding: 0, background: 'none', textAlign: 'left' }}
                  >
                    <Poster title={t.title} path={t.poster} w={82} label />
                    <span className="sm t2 num">{rating(t.rating)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(r.genres.length > 0 || r.countries.length > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {r.genres.length > 0 && <Top title="Жанры" rows={r.genres.map((g) => [g.name, g.n])} />}
              {r.countries.length > 0 && <Top title="Страны" rows={r.countries.map((c) => [country(c.code), c.n])} />}
            </div>
          )}

          {r.busiestDay && (
            <p className="t2">
              Самый киношный день — {longDate(r.busiestDay.date)}: {r.busiestDay.n} {plural(r.busiestDay.n, 'фильм', 'фильма', 'фильмов')}
            </p>
          )}
        </>
      )}
    </main>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="card" style={{ gap: 2, padding: 12 }}>
      <span className="D num" style={{ fontSize: 28, lineHeight: '30px' }}>{n}</span>
      <span className="sm t2">{label}</span>
    </div>
  );
}

function Top({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="col" style={{ gap: 4, minWidth: 0 }}>
      <h2 className="lb">{title}</h2>
      {rows.map(([name, n]) => (
        <div key={name} className="between sm" style={{ minHeight: 24 }}>
          <span className="ell">{name}</span>
          <span className="t3 num">{n}</span>
        </div>
      ))}
    </section>
  );
}
