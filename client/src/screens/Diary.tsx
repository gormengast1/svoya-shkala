import { useState, type CSSProperties } from 'react';
import { api, type DiaryItem, type SeriesDay } from '../api/index.ts';
import { counted, daysBetween, fullDate, groupBy, longDate, MONTHS_NOM, rating as fmt, today, WEEK, weekday } from '../format.ts';
import { useChrome } from '../chrome.tsx';
import { ofEpisodes } from '../series/bits.tsx';
import { cardOf, useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { Chip, Chips, Sec, Seg } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Pick } from '../ui/Pick.tsx';
import { authorOf, Poster, posterUrl } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { fits, isOff, OFF, readFilter, writeFilter, type DiaryFilter } from './diaryFilter.ts';
import { YearRecap } from './Recap.tsx';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';

const VIEWS = [tr('Лента'), tr('Календарь'), tr('Итоги')] as const;
const VIEW_IDS = ['feed', 'days', 'sum'] as const; // в адресе: название меняется с языком

const avg = (r: string) => tr('в среднем {0}', r);

// Живёт в «Профиле»: открывается поверх, с кнопкой «Назад»
export function Diary({ view: first = 'feed' }: { view?: 'days' | 'feed' }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  // где остановился: вкладку закрывают и открывают, место должно остаться
  const [id, setView] = useParam<(typeof VIEW_IDS)[number]>('view', first, VIEW_IDS);
  const view = VIEWS[VIEW_IDS.indexOf(id)]!;
  const [picked_, setPicked] = useParam<string>('year', '');
  const picked = Number(picked_);
  const p = useLoad(() => api.profile(), [], 'profile');
  const waiting = api.pendingDiary();
  const years = [...new Set([...(p.data?.years ?? []).map((y) => y.year), ...waiting.map((e) => Number(e.watchedOn?.slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
  const year = picked && years.includes(picked) ? picked : years[0];

  return (
    <main className="screen">
      <h1>{tr('Дневник')}</h1>
      <Seg label={tr('Вид дневника')} value={view} options={VIEWS} onChange={(v) => setView(VIEW_IDS[VIEWS.indexOf(v)]!)} />
      {waiting.filter((e) => e.refused).map((e) => <Refused key={e.id} e={e} />)}
      {!p.data && (p.error ? <ErrorBox error={p.error} retry={p.reload} /> : <Skeleton rows={6} />)}
      {p.data && !year && (
        <Empty title={tr('Дневник пуст')}>
          <p className="note">{tr('Запиши фильм или книгу кнопкой «+» или перенеси историю из Letterboxd')}</p>
          <button className="btn" onClick={() => nav.push({ name: 'import' })}>{tr('Перенести из Letterboxd')}</button>
        </Empty>
      )}
      {year && view !== tr('Календарь') && (
        <Chips label={tr('Год')} value={String(year)} options={years.map((y) => [String(y), String(y)] as const)} onChange={(y) => setPicked(y)} />
      )}
      {year && view === tr('Лента') && <Feed key={year} year={year} waiting={waiting} />}
      {year && view === tr('Календарь') && <Calendar years={years} waiting={waiting} />}
      {year && view === tr('Итоги') && <YearRecap key={year} year={year} />}
    </main>
  );
}

// Отметки серий за день одной строкой
const ofDay = (x: SeriesDay): DiaryItem => ({
  id: `${x.on}.${x.workId}`, workId: x.workId, kind: 'series', title: x.title, year: x.year, poster: x.poster, watchedOn: x.on, rating: null,
  rewatch: false, liked: false, inCinema: false, hasReview: false, createdAt: x.on, episodes: ofEpisodes(x),
});

// Год целиком: в месяце сразу верные число и средняя
function useYear(year: number, waiting: DiaryItem[]) {
  const d = useLoad(() => api.diary({ year, limit: 1000 }), [year], `diary.${year}`);
  const s = useLoad(() => api.series.days(year), [year], `days.${year}`); // не пришло: дневник показываем без серий
  const mine = waiting.filter((e) => e.watchedOn?.startsWith(`${year}-`));
  return { ...d, items: d.data && [...mine, ...d.data.items, ...(s.data?.items ?? []).map(ofDay)].sort((a, b) => b.watchedOn!.localeCompare(a.watchedOn!)) };
}

const shade = (r: number | null) => `var(--k${r == null ? 4 : r >= 4.5 ? 1 : r >= 3.5 ? 2 : r >= 2.5 ? 3 : 4})`;

function Feed({ year, waiting }: { year: number; waiting: DiaryItem[] }) {
  const { items: whole, error, reload } = useYear(year, waiting);
  // отбор остаётся и на другом годе, и после ухода с вкладки
  const [kept, keep] = useParam<string>('filter', '');
  const filter = readFilter(kept);
  const change = (f: DiaryFilter) => keep(writeFilter(f));
  if (!whole) return error ? <ErrorBox error={error} retry={reload} /> : <Skeleton rows={6} />;

  const off = isOff(filter);
  const items = off ? whole : whole.filter((e) => fits(e, filter));
  return (
    <>
      <Filters value={filter} onChange={change} mixed={new Set(whole.map((e) => e.kind ?? 'film')).size > 1} />
      {!off && (
        <div className="row" role="status">
          <span className="note grow">{items.length ? tr('Нашлось: {0}', counted(items)) : tr('За {0} год ничего не нашлось', year)}</span>
          <button className="lk" onClick={() => change(OFF)}>{tr('Сбросить')}</button>
        </div>
      )}
      <Months items={items} whole={off} />
    </>
  );
}

const RATES: [string, string][] = [['', tr('Любая оценка')], ...Array.from({ length: 10 }, (_, i) => 5 - i / 2).map((r): [string, string] => [String(r), tr('Оценка {0}', fmt(r))]), ['none', tr('Без оценки')]];
const KINDS: [string, string][] = [['', tr('Всё подряд')], ['film', tr('Фильмы')], ['series', tr('Сериалы')], ['book', tr('Книги')]];

function Filters({ value: f, onChange, mixed }: { value: DiaryFilter; onChange: (f: DiaryFilter) => void; mixed: boolean }) {
  return (
    <div className="chips" role="group" aria-label={tr('Отбор записей')}>
      <Pick label={tr('Оценка')} value={f.rating} options={RATES} on={!!f.rating} onChange={(rating) => onChange({ ...f, rating })} />
      <Chip on={f.liked} onClick={() => onChange({ ...f, liked: !f.liked })}>{f.liked && <Icon name="check" size={16} />}{tr('Нравится')}</Chip>
      <Chip on={f.rewatch} onClick={() => onChange({ ...f, rewatch: !f.rewatch })}>{f.rewatch && <Icon name="check" size={16} />}{tr('Повтор')}</Chip>
      <Chip on={f.review} onClick={() => onChange({ ...f, review: !f.review })}>{f.review && <Icon name="check" size={16} />}{tr('С рецензией')}</Chip>
      {(mixed || f.kind) && <Pick label={tr('Что показать')} value={f.kind} options={KINDS} on={!!f.kind} onChange={(kind) => onChange({ ...f, kind })} />}
    </div>
  );
}

function Months({ items, whole }: { items: DiaryItem[]; whole: boolean }) {
  const nav = useNav();
  const months = groupBy(items.map((e, i) => ({ e, i })), ({ e }) => e.watchedOn!.slice(0, 7));
  // при отборе между записями лежат скрытые: перерывом это не назовёшь
  const apart = (a: DiaryItem, b: DiaryItem) => whole && daysBetween(b.watchedOn!, a.watchedOn!) > 7;
  return [...months].map(([key, rows]) => {
    const rated = rows.map((r) => r.e.rating).filter((r) => r != null);
    return (
      <section key={key}>
        <h2 className="month">
          {MONTHS_NOM[Number(key.slice(5)) - 1]}
          <span className="note">
            {counted(rows.map((r) => r.e))}
            {rated.length > 1 && `, ${avg(fmt(Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10))}`}
          </span>
        </h2>
        <div className="feed" style={{ marginTop: 0 }}>
          {rows.map(({ e, i }) => {
            const prev = items[i - 1];
            const next = items[i + 1];
            const first = prev?.watchedOn !== e.watchedOn;
            return (
              <button
                key={e.id}
                className={`en${first ? '' : ' same'}`}
                style={{ '--k': shade(e.rating), '--n': shade((next ?? e).rating) } as CSSProperties}
                onClick={() => nav.push(cardOf(e, e.workId))}
              >
                {/* линия: тон по оценке, пунктир — перерыв больше недели */}
                <span className={`ax${e.rating == null ? ' none' : ''}`} aria-hidden="true">
                  {prev && <u className={apart(prev, e) ? 'long' : undefined} />}
                  {next && <s className={apart(e, next) ? 'long' : undefined} />}
                </span>
                <span className="d">
                  {first && <>{Number(e.watchedOn!.slice(8))}<small>{WEEK[weekday(e.watchedOn!)]}</small></>}
                </span>
                <span className="tx">
                  <span className="grow">
                    <span className="meta">
                      {e.episodes ?? (e.rating == null ? tr('Без оценки') : null)}
                      <Marks rating={e.rating} liked={e.liked} review={e.hasReview} inCinema={e.inCinema} />
                      <span className="grow" />
                      {e.pending ? <><Icon name="offline" size={16} />{e.refused ? tr('не принято') : tr('ждёт')}</> : e.rewatch && <><Icon name="rewatch" size={16} />{tr('Повтор')}</>}
                    </span>
                    <b>{e.title}</b>
                    <span className="note">{[e.directors?.join(', '), e.year].filter(Boolean).join(', ')}</span>
                  </span>
                  <Poster title={e.title} path={e.poster} author={authorOf(e)} w={56} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  });
}

function Calendar({ years, waiting }: { years: number[]; waiting: DiaryItem[] }) {
  const nav = useNav();
  const now = today().slice(0, 7);
  // открываем последний месяц, в котором что-то есть
  const [month, setMonth] = useParam<string>('month', '');
  const [day, setDay] = useState<string | null>(null);
  const latest = useYear(years[0]!, waiting);
  const key = (/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month) || latest.items?.[0]?.watchedOn?.slice(0, 7) || now;
  const [y, m] = key.split('-').map(Number) as [number, number];
  const { items, error, reload } = useYear(y, waiting);

  const go = (d: number) => {
    const n = new Date(y, m - 1 + d, 1);
    setDay(null);
    setMonth(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`);
  };
  const list = (items ?? []).filter((e) => e.watchedOn!.startsWith(key));
  const byDay = groupBy(list, (e) => e.watchedOn!);
  const below = day ? (byDay.get(day) ?? []) : list;

  return (
    <>
      <div className="row" style={{ margin: '0 -12px' }}>
        <button className="ib" aria-label={tr('Предыдущий месяц')} disabled={y < years.at(-1)!} onClick={() => go(-1)}><Icon name="prev" /></button>
        <div className="grow center" aria-live="polite">
          <h2>{MONTHS_NOM[m - 1]} {y}</h2>
          <span className="note">{items ? counted(list) || tr('Пусто') : tr('Загружаем')}</span>
        </div>
        <button className="ib" aria-label={tr('Следующий месяц')} disabled={key >= now} onClick={() => go(1)}><Icon name="chevron" /></button>
      </div>
      {error && !items ? <ErrorBox error={error} retry={reload} /> : null}
      <div className="cal">
        {WEEK.map((w) => <small key={w}>{w}</small>)}
        {Array.from({ length: weekday(`${key}-01`) }, (_, i) => <span key={`_${i}`} />)}
        {Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
          const d = `${key}-${String(i + 1).padStart(2, '0')}`;
          const seen = byDay.get(d);
          if (!seen) return <span key={d} className={`c${d === today() ? ' now' : ''}`}>{i + 1}</span>;
          const src = posterUrl(seen.find((e) => e.poster)?.poster);
          return (
            <button key={d} className={`c${src ? ' im' : ''}`} aria-pressed={day === d} aria-label={`${longDate(d)}, ${counted(seen)}`} onClick={() => setDay(day === d ? null : d)}>
              {src && <img src={src} alt="" loading="lazy" />}
              <b>{i + 1}</b>
            </button>
          );
        })}
      </div>
      {below.length > 0 && (
        <>
          <Sec title={day ? fullDate(day) : tr('За месяц')} />
          <div className="list">
            {below.map((e) => (
              <button key={e.id} onClick={() => nav.push(cardOf(e, e.workId))}>
                <Poster title={e.title} path={e.poster} author={authorOf(e)} w={40} />
                <span className="grow">
                  <b className="t16" style={{ display: 'block' }}>{e.title}</b>
                  <span className="note">{[longDate(e.watchedOn!), e.episodes].filter(Boolean).join(' · ')}</span>
                </span>
                <Marks rating={e.rating} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Refused({ e }: { e: DiaryItem }) {
  return (
    <div className="card" role="alert">
      <p>{tr('«{0}» не записался: {1}', e.title, e.refused)}</p>
      <div className="btns">
        <button className="btn btn-main" onClick={() => (api.retryPending(e.id), bump())}>{tr('Отправить ещё раз')}</button>
        <button className="btn" onClick={() => void api.deleteEntry(e.id).then(bump)}>{tr('Убрать')}</button>
      </div>
    </div>
  );
}
