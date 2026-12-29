import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type BookYear, type Recap as Data } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books, country, dec, films, genre, longDate, num, pages, plural, rating as fmt, runtime, WEEK_FULL } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { BookTile } from '../ui/BookBits.tsx';
import { Chip } from '../ui/Bits.tsx';
import { Grid, Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import type { Block, BlockRow } from '../blockPicture.ts';
import { WorldMap } from '../ui/WorldMap.tsx';
import { Months } from '../ui/Months.tsx';
import { titleLang, tr } from '../i18n.ts';

const views = (n: number) => `${num(n)} ${plural(n, 'просмотр', 'просмотра', 'просмотров')}`;
const days = (n: number) => `${num(n)} ${plural(n, 'день', 'дня', 'дней')}`;
const theme = (name: string) => tr(`t:${name}`).replace(/^t:/, '');
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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

// Фильмы, которые стоят за числом
export function YearFilms({ title, items }: { title: string; items: Data['works'][string][] }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  return (
    <main className="screen">
      <h1>{title}</h1>
      <p className="note">{films(items.length)}</p>
      <Grid items={items} />
    </main>
  );
}

export function YearBooks({ title, items }: { title: string; items: BookYear['books'] }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  return (
    <main className="screen">
      <h1>{title}</h1>
      <p className="note">{books(items.length)}</p>
      <div className="grid">{items.map((b) => <BookTile key={b.id} b={b}><Marks rating={b.rating} size={12} /></BookTile>)}</div>
    </main>
  );
}

export function YearRecap({ year }: { year: number }) {
  const d = useLoad(() => api.recap(year), [year], `year.${year}`);
  const r = d.data;
  // Темы и актёров для старых записей сервер досматривает в TMDB: заглядываем, пока число тает
  const left = useRef({ n: Infinity, idle: 0 });
  useEffect(() => {
    if (!r?.waiting || d.loading) return;
    left.current = r.waiting < left.current.n ? { n: r.waiting, idle: 0 } : { ...left.current, idle: left.current.idle + 1 };
    if (left.current.idle > 5) return;
    const t = window.setTimeout(d.reload, 4000);
    return () => window.clearTimeout(t);
  }, [r, d.loading, d.reload]);

  if (!r) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />;
  if (r.films === 0) return r.read ? <ReadYear y={r.read} year={r.year} alone /> : <Empty title={tr('В этом году записей нет')}><p className="note">{tr('Запиши фильм или книгу, и итоги соберутся сами')}</p></Empty>;
  return <Year r={r} />;
}

function Year({ r }: { r: Data }) {
  const nav = useNav();
  const film = (id: string) => nav.push({ name: 'film', id });
  const show = (title: string, ids: string[]) => nav.push({ name: 'yearFilms', title, items: [...new Set(ids)].map((id) => r.works[id]!) });
  const tiles = (ids: string[]) => ids.map((id) => r.works[id]!);
  // Картинку увидят другие, поэтому заголовки на ней от первого лица
  const share = (b: Omit<Block, 'year'>) => () => nav.push({ name: 'picture', of: { kind: 'block', year: r.year, ...b } });
  const side = (g: { name: string; ids: string[] }, note?: string): BlockRow => ({ name: g.name, note: [films(g.ids.length), note].filter(Boolean).join(', '), side: tiles(g.ids.slice(0, 4)) });
  const more = r.past ? r.films - r.past.films : 0;
  const past = r.past && (r.past.whole
    ? more === 0 ? tr('Столько же, сколько в {0}', r.year - 1) : more > 0 ? tr('Это на {0} больше, чем в {1}', num(more), r.year - 1) : tr('Это на {0} меньше, чем в {1}', num(-more), r.year - 1)
    : more === 0 ? tr('Столько же, сколько к этому дню в {0}', r.year - 1) : more > 0 ? tr('Это на {0} больше, чем к этому дню в {1}', num(more), r.year - 1) : tr('Это на {0} меньше, чем к этому дню в {1}', num(-more), r.year - 1));
  const fresh = r.countries.filter((c) => c.first).map((c) => country(c.name));
  const edges = ([
    [tr('Первый в году'), r.log[0]!.id, longDate(r.log[0]!.date)],
    [tr('Последний'), r.log.at(-1)!.id, longDate(r.log.at(-1)!.date)],
    [tr('Самый длинный'), r.edges.longest?.id, runtime(r.edges.longest?.n ?? null)],
    [tr('Самый короткий'), r.edges.shortest?.id, runtime(r.edges.shortest?.n ?? null)],
    [tr('Самый старый'), r.edges.oldest?.id, r.edges.oldest?.n],
    [tr('Самый редкий'), r.rare?.id, r.rare && tr('Оценок в TMDB: {0}', num(r.rare.votes))],
  ] as const).filter((x) => x[1]);
  const read = useRef<HTMLDivElement>(null);
  const [every, setEvery] = useState(false);
  const land = `${num(r.countries.length)} ${plural(r.countries.length, 'страна', 'страны', 'стран')}`;
  const sure = r.films >= 10; // по пяти фильмам о вкусе не судят

  return (
    <>
      <div className="col">
        <p className="yr-sum"><span className="t56">{num(r.films)}</span> <span className="serif t24">{plural(r.films, 'фильм', 'фильма', 'фильмов')}</span></p>
        <p className="t16">
          {[r.hours > 0 && `${num(r.hours)} ${plural(r.hours, 'час', 'часа', 'часов')}`, r.rewatches > 0 && `${r.rewatches} ${plural(r.rewatches, 'повтор', 'повтора', 'повторов')}`, r.average != null && tr('средняя оценка {0}', dec(Math.round(r.average * 10) / 10))].filter(Boolean).join(', ')}
        </p>
        {past && <p className="note">{past}</p>}
        {r.read && <button className="lk yr-more" onClick={() => read.current?.scrollIntoView({ block: 'start' })}>{tr('И ещё {0}', books(r.read.books.length))}</button>}
      </div>

      <Sheet r={r} show={show} />
      <button className="btn" onClick={() => nav.push({ name: 'picture', of: { kind: 'year', recap: r } })}>{tr('Картинка года')}</button>

      {r.best.length > 0 && <Part title={tr('Лучшее за год')} all={r.best.length > 3 ? () => show(tr('Лучшее за год'), r.best) : undefined} share={share({ title: tr('Лучшее за год'), tiles: tiles(r.best.slice(0, 6)) })}><Rail items={tiles(r.best)} /></Part>}
      {r.bestNew.length > 2 && r.bestNew.join() !== r.best.join() && <Part title={tr('Лучшее из вышедшего в {0}', r.year)} share={share({ title: tr('Лучшее из вышедшего в {0}', r.year), tiles: tiles(r.bestNew.slice(0, 6)) })}><Rail items={tiles(r.bestNew)} /></Part>}

      {(r.themes.length > 0 || r.waiting > 0) && (
        <Part
          title={tr('О чём был твой год')}
          note={r.waiting > 0 ? tr('Собираем темы и актёров, осталось фильмов: {0}', num(r.waiting)) : r.moods.length > 0 ? tr('Настроение чаще всего: {0}', r.moods.slice(0, 2).map((m) => theme(m.name)).join(', ')) : undefined}
          share={r.themes.length > 0 && !r.waiting ? share({ title: tr('О чём был мой год'), rows: r.themes.map((t) => side({ name: theme(t.name), ids: t.ids })) }) : undefined}
        >
          <div className="yr-g">{r.themes.map((t) => <Row key={t.name} name={theme(t.name)} ids={t.ids} r={r} onClick={() => show(theme(t.name), t.ids)} />)}</div>
        </Part>
      )}

      {r.era && sure && <Era era={r.era} show={show} share={share} />}

      {r.genres.length > 1 && sure && (
        <Part title={shiftTitle(r.genres)} note={r.genres[0]!.before != null ? tr('Полоска: доля в этом году. Черта: сколько было раньше') : undefined} share={share({ title: tr('Жанры года'), note: r.genres[0]!.before != null ? tr('Полоска: доля в этом году. Черта: сколько было раньше') : undefined, rows: r.genres.map((g) => ({ name: upper(genre(g.name)), value: `${g.share}%`, bar: [g.share, g.before] })) })}>
          <div className="yr-g">
            {r.genres.map((g) => (
              <button key={g.name} className="yr-s" onClick={() => show(upper(genre(g.name)), g.ids)}>
                <span className="row"><b className="grow">{upper(genre(g.name))}</b><span className="note">{g.before != null && Math.abs(g.share - g.before) >= 5 ? tr('{0}%, было {1}%', g.share, g.before) : `${g.share}%`}</span></span>
                <span className="yr-b" aria-hidden="true"><i style={{ width: `${g.share}%` }} />{g.before != null && <u style={{ left: `${g.before}%` }} />}</span>
              </button>
            ))}
          </div>
        </Part>
      )}

      {r.found.length > 0 && (
        <Part title={tr('Открытия года')} note={tr('Режиссёры, которых ты раньше не смотрел')} share={share({ title: tr('Открытия года'), note: tr('Режиссёры, которых раньше не было в моём дневнике'), rows: r.found.map((g) => side(g, tr('в среднем {0}', fmt(g.average)))) })}>
          <div className="yr-g">{r.found.map((g) => <Row key={g.name} name={g.name} note={tr('в среднем {0}', fmt(g.average))} ids={g.ids} r={r} onClick={() => show(g.name, g.ids)} />)}</div>
        </Part>
      )}
      {r.directors.length > 0 && (
        <Part title={tr('К кому возвращался')} share={share({ title: tr('К кому возвращался'), rows: r.directors.map((g) => side(g)) })}>
          <div className="yr-g">{r.directors.map((g) => <Row key={g.name} name={g.name} ids={g.ids} r={r} onClick={() => show(g.name, g.ids)} />)}</div>
        </Part>
      )}
      {r.actors.length > 0 && (
        <Part title={tr('Лица года')} share={share({ title: tr('Лица года'), rows: r.actors.map((g) => side(g)) })}>
          <div className="yr-g">{r.actors.map((g) => <Row key={g.name} name={g.name} ids={g.ids} r={r} onClick={() => show(g.name, g.ids)} />)}</div>
        </Part>
      )}
      {r.countries.length > 1 && (
        <Part title={land} note={fresh.length ? tr('Впервые: {0}', fresh.slice(0, 6).join(', ')) : undefined} share={share({ title: land, note: fresh.length ? tr('Впервые: {0}', fresh.slice(0, 6).join(', ')) : undefined, countries: r.countries.map((c) => c.name), rows: r.countries.slice(0, 6).map((c) => ({ name: country(c.name), value: num(c.ids.length), bar: [(c.ids.length / r.films) * 100, null] })) })}>
          <WorldMap items={r.countries.map((c) => ({ code: c.name, n: c.ids.length }))} onOpen={(code) => show(country(code), r.countries.find((c) => c.name === code)!.ids)} />
          <div className="chips wrap">
            {(every ? r.countries : r.countries.slice(0, 12)).map((c) => <Chip key={c.name} on={false} onClick={() => show(country(c.name), c.ids)}>{country(c.name)} {c.ids.length}</Chip>)}
            {!every && r.countries.length > 12 && <button className="lk" onClick={() => setEvery(true)}>{tr('Показать все страны')}</button>}
          </div>
        </Part>
      )}

      {r.changed.length > 0 && (
        <Part title={tr('Где ты передумал')} note={tr('Посмотрел ещё раз и поставил другую оценку')} share={share({ title: tr('Где я передумал'), rows: r.changed.map((c) => ({ name: r.works[c.id]!.title, note: tr('Было {0}, стало {1}', fmt(c.was), fmt(c.now)), lead: r.works[c.id]! })) })}>
          <Rail items={r.changed.map((c) => ({ ...r.works[c.id]!, was: c.was, now: c.now }))} note={(c) => <span className="note">{tr('Было {0}, стало {1}', fmt(c.was), fmt(c.now))}</span>} />
        </Part>
      )}
      {r.above.length + r.below.length > 0 && (
        <Part title={tr('Ты и остальные')} note={tr('Сравниваем со средней оценкой в TMDB')} share={share({
          title: tr('Я и остальные'), note: tr('Справа моя оценка, под названием средняя в TMDB'),
          rows: ([[tr('Мне понравилось больше'), r.above], [tr('Мне понравилось меньше'), r.below]] as const).flatMap(([name, list]): BlockRow[] => (list.length ? [{ head: true, name }, ...list.map((x) => ({ name: r.works[x.id]!.title, note: tr('у всех {0}', fmt(x.all)), value: fmt(x.mine), lead: r.works[x.id]! }))] : [])),
        })}>
          {([[tr('Тебе понравилось больше'), r.above], [tr('Тебе понравилось меньше'), r.below]] as const).map(([title, list]) => list.length > 0 && (
            <div key={title} className="yr-g">
              <b>{title}</b>
              {list.map((x) => (
                <button key={x.id} className="yr-r" onClick={() => film(x.id)}>
                  <Poster title={r.works[x.id]!.title} path={r.works[x.id]!.poster} w={40} />
                  <span className="grow t16" lang={titleLang}>{r.works[x.id]!.title}</span>
                  <span className="note yr-vs"><b>{fmt(x.mine)}</b><br />{tr('у всех {0}', fmt(x.all))}</span>
                </button>
              ))}
            </div>
          ))}
        </Part>
      )}
      {sure && (
        <Part title={tr('Крайности')} share={share({ title: tr('Крайности года'), rows: edges.map(([k, id, v]) => ({ name: r.works[id!]!.title, note: r.rare && k === tr('Самый редкий') ? `${k}, ${tr('оценок в TMDB: {0}', num(r.rare.votes))}` : `${k}, ${v}`, lead: r.works[id!]! })) })}>
          <div className="yr-e">
            {edges.map(([k, id, v]) => (
              <button key={k} onClick={() => film(id!)}>
                <Poster title={r.works[id!]!.title} path={r.works[id!]!.poster} w={56} />
                <span className="col"><span className="note">{k}</span><b lang={titleLang}>{r.works[id!]!.title}</b><span className="note">{v}</span></span>
              </button>
            ))}
          </div>
        </Part>
      )}
      {r.read && <div ref={read}><ReadYear y={r.read} year={r.year} /></div>}
    </>
  );
}

// Книги года: отдельно от фильмов, чтобы числа не смешивались. alone — фильмов в этом году не было
function ReadYear({ y, year, alone = false }: { y: BookYear; year: number; alone?: boolean }) {
  const nav = useNav();
  const n = y.books.length;
  const show = (title: string, items: BookYear['books']) => nav.push({ name: 'yearBooks', title, items });
  const of = (id: string) => y.books.find((b) => b.id === id)!;
  const edges = ([[tr('Самая толстая'), y.thickest], [tr('Самая тонкая'), y.thinnest]] as const).flatMap(([k, id]) => (id ? [[k, of(id)] as const] : []));
  const facts = [
    !alone && books(n), y.pages > 0 && pages(y.pages), y.average != null && tr('средняя оценка {0}', dec(Math.round(y.average * 10) / 10)),
  ].filter(Boolean).join(', ');
  const body = (
    <>
      {y.goal != null && <p className="note">{y.goal <= n ? tr('Цель выполнена: {0} из {1}', num(n), num(y.goal)) : tr('Цель на год: {0} из {1}', num(n), num(y.goal))}</p>}
      {y.pages > 0 && y.noPages > 0 && <p className="note">{tr('Без числа страниц: {0}', books(y.noPages))}</p>}
      <div className="rail">{y.books.slice(0, 12).map((b) => <BookTile key={b.id} b={b}><Marks rating={b.rating} size={12} /></BookTile>)}</div>
      {edges.length > 0 && (
        <div className="yr-e">
          {edges.map(([k, b]) => (
            <button key={k} onClick={() => nav.push({ name: 'book', id: b.id })}>
              <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={56} />
              <span className="col"><span className="note">{k}</span><b lang={titleLang}>{b.title}</b><span className="note">{pages(b.pages!)}</span></span>
            </button>
          ))}
        </div>
      )}
      {y.authors.length > 0 && (
        <div className="yr-g">
          <b>{tr('Авторы года')}</b>
          {y.authors.map((a) => (
            <button key={a.name} className="yr-r" onClick={() => show(a.name, a.ids.map(of))}>
              <span className="grow col"><b className="t16">{a.name}</b><span className="note">{books(a.ids.length)}</span></span>
              <span className="yr-st" aria-hidden="true">{a.ids.slice(0, 4).map((id) => <Poster key={id} title={of(id).title} author="" path={of(id).poster} w={36} />)}</span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </div>
      )}
    </>
  );
  const all = n > 3 ? () => show(tr('Книги года'), y.books) : undefined;
  const share = () => nav.push({ name: 'picture', of: { kind: 'block', year, title: tr('Книги года'), note: [books(n), y.pages > 0 && pages(y.pages)].filter(Boolean).join(', '), tiles: [...y.books].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 6) } });
  if (!alone) return <Part title={tr('Книги года')} note={facts} all={all} share={share}>{body}</Part>;
  return (
    <>
      <div className="col">
        <p className="yr-sum"><span className="t56">{num(n)}</span> <span className="serif t24">{plural(n, 'книга', 'книги', 'книг')}</span></p>
        {facts && <p className="t16">{facts}</p>}
      </div>
      <Part title={tr('Книги года')} all={all} share={share}>{body}</Part>
    </>
  );
}

interface Lens { id: string; name: string; say: string; on: (e: Data['log'][number]) => boolean }

// Просмотры по месяцам и то, чем график можно спросить
function Sheet({ r, show }: { r: Data; show: (title: string, ids: string[]) => void }) {
  const [lens, setLens] = useState<string | null>(null);
  const top = Math.max(...r.byWeekday);
  const week = r.byWeekday.indexOf(top);
  const inside = (s: { from: string; to: string }) => (e: { date: string }) => e.date >= s.from && e.date <= s.to;
  const all = [
    { id: 'best', name: tr('Лучшие'), say: tr('Оценка 4,5 и выше'), on: (e) => (e.rating ?? 0) >= 4.5 },
    { id: 'again', name: tr('Повторы'), say: tr('Смотрел не в первый раз'), on: (e) => e.again },
    { id: 'cinema', name: tr('В зале'), say: tr('Смотрел в кинотеатре'), on: (e) => e.cinema },
    r.log.length >= 10 && top > r.log.length / 5 && { id: 'week', name: upper(WEEK_FULL[week]!), say: tr('Твой день недели'), on: (e) => (new Date(`${e.date}T12:00`).getDay() + 6) % 7 === week },
    r.streak && { id: 'streak', name: tr('Подряд'), say: tr('С {0} по {1} ни дня без кино, {2}', longDate(r.streak.from), longDate(r.streak.to), days(r.streak.days)), on: inside(r.streak) },
    r.gap && r.gap.days >= 5 && { id: 'gap', name: tr('Перерыв'), say: tr('С {0} по {1} ничего, {2}', longDate(r.gap.from), longDate(r.gap.to), days(r.gap.days)), on: () => false },
    r.busiest && r.busiest.n > 2 && { id: 'busy', name: tr('Самый полный день'), say: longDate(r.busiest.date), on: (e) => e.date === r.busiest!.date },
    r.log.length >= 100 && { id: 'hundred', name: tr('Сотый'), say: `${longDate(r.log[99]!.date)}: ${r.works[r.log[99]!.id]!.title}`, on: (e) => e === r.log[99] },
  ] satisfies (false | null | Lens)[];
  const lenses = (all as (false | null | Lens)[]).flatMap((l) => (l && (l.id === 'gap' || r.log.some(l.on)) ? [l] : []));
  const focus = lenses.find((l) => l.id === lens) ?? null;
  const hit = focus ? r.log.filter(focus.on) : [];

  return (
    <div className="col" style={{ gap: 12 }}>
      <Months r={r} on={hit.length ? focus!.on : null} />
      <div className="chips" role="group" aria-label={tr('Показать на графике')} style={{ margin: '-4px calc(-1 * var(--pad))' }}>
        {lenses.map((l) => <Chip key={l.id} on={l.id === lens} onClick={() => setLens(l.id === lens ? null : l.id)}>{l.name}</Chip>)}
      </div>
      {focus && (
        <div className="yr-c yr-r" aria-live="polite">
          <span className="grow col">{hit.length > 0 && <b className="t16">{views(hit.length)}</b>}<span className="note">{focus.say}</span></span>
          {hit.length > 0 && <button className="lk" onClick={() => show(focus.name, hit.map((e) => e.id))}>{tr('Открыть')}</button>}
        </div>
      )}
    </div>
  );
}

// share — картинка этого блока для истории
function Part({ title, note, all, share, children }: { title: string; note?: string; all?: () => void; share?: () => void; children: ReactNode }) {
  return (
    <section className="yr-p">
      <div className="row">
        <h2 className="grow">{title}</h2>
        {all && <button className="lk" onClick={all}>{tr('Все')}</button>}
        {share && <button className="ib edge" aria-label={tr('Картинка для истории: {0}', title)} onClick={share}><Icon name="share" size={20} /></button>}
      </div>
      {note && <p className="note">{note}</p>}
      {children}
    </section>
  );
}

// Имя, сколько фильмов и сами фильмы стопкой
function Row({ name, note, ids, r, onClick }: { name: string; note?: string; ids: string[]; r: Data; onClick: () => void }) {
  return (
    <button className="yr-r" onClick={onClick}>
      <span className="grow col"><b className="t16">{name}</b><span className="note">{[films(ids.length), note].filter(Boolean).join(', ')}</span></span>
      <span className="yr-st" aria-hidden="true">{ids.slice(0, 4).map((id) => <Poster key={id} title="" path={r.works[id]!.poster} w={36} />)}</span>
      <Icon name="chevron" size={16} />
    </button>
  );
}

function Era({ era, show, share }: { era: NonNullable<Data['era']>; show: (title: string, ids: string[]) => void; share: (b: Omit<Block, 'year'>) => () => void }) {
  const decade = Math.floor(era.median / 10) * 10;
  const max = Math.max(...era.decades.map((d) => d.ids.length));
  // пустые десятилетия между крайними тоже показываем: пропуск виден
  const first = era.decades[0]!.from;
  const cols = Array.from({ length: (era.decades.at(-1)!.from - first) / 10 + 1 }, (_, i) => era.decades.find((d) => d.from === first + i * 10) ?? { from: first + i * 10, ids: [] as string[] });
  return (
    <Part
      title={tr('Ты смотришь как зритель {0}-х', decade)}
      note={[tr('Половина фильмов вышла не позже {0} года', era.median), era.before != null && Math.abs(era.before - era.median) > 1 && tr('Раньше эта граница была на {0}', era.before)].filter(Boolean).join('. ')}
      share={share({
        title: tr('Мои десятилетия'), note: tr('Половина фильмов вышла не позже {0} года', era.median),
        rows: era.decades.slice(-10).map((d) => ({ name: tr('{0}-е', d.from), value: num(d.ids.length), bar: [(d.ids.length / max) * 100, null] })),
      })}
    >
      <div className="bars yr-d" role="group" aria-label={tr('Десятилетия')}>
        {cols.map((d) => (
          <button key={d.from} data-on={d.from === decade ? '' : undefined} disabled={!d.ids.length} aria-label={`${tr('{0}-е', d.from)}: ${films(d.ids.length)}`} onClick={() => show(tr('{0}-е', d.from), d.ids)}>
            <span aria-hidden="true">{d.ids.length || ''}</span>
            {d.ids.length > 0 && <i style={{ height: Math.round((d.ids.length / max) * 88) }} />}
            <span aria-hidden="true">{d.from === first || d.from === 2000 ? d.from : String(d.from % 100).padStart(2, '0')}</span>
          </button>
        ))}
      </div>
    </Part>
  );
}

// Вывод вместо названия графика: какой жанр сильнее всего отличается от обычного
function shiftTitle(genres: Data['genres']): string {
  const g = genres.filter((x) => x.before != null).sort((a, b) => Math.abs(b.share - b.before!) - Math.abs(a.share - a.before!))[0];
  if (!g || Math.abs(g.share - g.before!) < 5) return tr('Жанры года');
  return g.share > g.before! ? tr('Больше обычного: {0}', genre(g.name)) : tr('Меньше обычного: {0}', genre(g.name));
}
