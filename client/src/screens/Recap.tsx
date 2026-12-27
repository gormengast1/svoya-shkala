import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, films, genre, longDate, MONTHS_NOM, num, plural, rating, WEEK, WEEK_FULL } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Sec } from '../ui/Bits.tsx';
import { Columns } from '../ui/Bars.tsx';
import { Rail } from '../ui/Grid.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';

const IN_MONTH = [tr('январе'), tr('феврале'), tr('марте'), tr('апреле'), tr('мае'), tr('июне'), tr('июле'), tr('августе'), tr('сентябре'), tr('октябре'), tr('ноябре'), tr('декабре')];
const AROUND = 2 * Math.PI * 44;

export function Recap({ year }: { year: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  return (
    <main className="screen">
      <h1>{tr('Итоги {0}', year)}</h1>
      <YearRecap year={year} />
    </main>
  );
}

export function YearRecap({ year }: { year: number }) {
  const d = useLoad(() => api.recap(year), [year], `recap.${year}`);
  const r = d.data;
  if (!r) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />;
  if (r.films === 0) return <Empty title={tr('В этом году записей нет')}><p className="note">{tr('Запиши фильм, и итоги соберутся сами')}</p></Empty>;

  const first = r.entries - r.rewatches;
  const top = Math.max(...r.byMonth);
  const facts: [string, string][] = [];
  if (r.hours > 0) facts.push([tr('Всего у экрана'), `${num(r.hours)} ${plural(r.hours, 'час', 'часа', 'часов')}`]);
  if (r.inCinema > 0) facts.push([tr('В зале'), films(r.inCinema)]);
  if (r.busiestDay) facts.push([tr('Больше всего за день'), `${films(r.busiestDay.n)}, ${longDate(r.busiestDay.date)}`]);
  if (r.streak) facts.push([tr('Дней подряд с фильмом'), tr('{0}, до {1}', r.streak.days, longDate(r.streak.to))]);
  if (r.gap > 1) facts.push([tr('Самый долгий перерыв'), `${r.gap} ${plural(r.gap, 'день', 'дня', 'дней')}`]);
  if (r.oldest) facts.push([tr('Самый старый фильм'), `${r.oldest.title}, ${r.oldest.year}`]);
  if (r.genres.length) facts.push([tr('Чаще всего жанры'), r.genres.slice(0, 3).map((g) => `${genre(g.name)} ${g.n}`).join(', ')]);
  if (r.countries.length) facts.push([tr('Чаще всего страны'), r.countries.slice(0, 3).map((c) => `${country(c.code)} ${c.n}`).join(', ')]);

  return (
    <>
      <div className="card">
        <div className="row" style={{ gap: 16 }}>
          <svg className="ring" viewBox="0 0 104 104" aria-hidden="true">
            <circle cx="52" cy="52" r="44" fill="none" stroke="var(--track)" strokeWidth="8" />
            <circle cx="52" cy="52" r="44" fill="none" stroke="var(--accent)" strokeWidth="8" strokeDasharray={`${(AROUND * first) / r.entries} ${AROUND}`} transform="rotate(-90 52 52)" />
            <text x="52" y="63" textAnchor="middle">{r.entries}</text>
          </svg>
          <div className="col grow">
            <span className="serif t24">{num(r.entries)} {plural(r.entries, 'просмотр', 'просмотра', 'просмотров')}</span>
            <span className="note">{tr('{0} впервые', first)}, {r.rewatches} {plural(r.rewatches, 'повтор', 'повтора', 'повторов')}</span>
            {r.average != null && <span className="note">{tr('Средняя оценка {0}', rating(Math.round(r.average * 10) / 10))}</span>}
          </div>
        </div>
      </div>
      <div className="card">
        <b>{tr('По месяцам')}</b>
        <Columns values={r.byMonth} labels={MONTHS_NOM.map((m) => m[0]!)} say={(i) => MONTHS_NOM[i]!} height={108} />
        <span className="note">{tr('Больше всего в {0}: {1}', IN_MONTH[r.byMonth.indexOf(top)], films(top))}</span>
      </div>
      <div className="card">
        <b>{tr('Дни недели')}</b>
        <Columns values={r.byWeekday} labels={WEEK} say={(i) => WEEK_FULL[i]!} height={66} />
        <span className="note">{tr('Твой день: {0}', WEEK_FULL[r.byWeekday.indexOf(Math.max(...r.byWeekday))])}</span>
      </div>
      {r.topRated.length > 0 && (
        <>
          <Sec title={tr('Лучшее за год')} />
          <Rail items={r.topRated.map((t) => ({ ...t, id: t.workId, year: null }))} />
        </>
      )}
      {facts.length > 0 && (
        <>
          <Sec title={tr('Подробности')} />
          <div className="list">
            {facts.map(([k, v]) => <div key={k} className="fact"><span>{k}</span><span>{v}</span></div>)}
          </div>
        </>
      )}
    </>
  );
}
