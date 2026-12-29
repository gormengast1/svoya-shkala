import { useEffect, useState } from 'react';
import { ahead, AFISHA, filmPage, placePage, type Session } from '@domain/cinema.ts';
import { api, type AfishaDay, type AfishaFilm } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { genre, longDate, runtime } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useParam } from '../place.ts';
import { useAdding } from '../screens/Search.tsx';
import { useLoad } from '../store.ts';
import { onReturn, openLink, shareLink } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chips, LinkRow, Out, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { cheapest, forCard, isToday, loadAfisha, nameOf, sessionsOf, showings, sum } from './data.ts';

const TICK = 60_000;
const WAIT = 5_000;

// Расписание на сегодня. Собирается на сервере минуту-две, поэтому первый за день его ждёт
function useAfisha() {
  const d = useLoad(() => loadAfisha(), [], 'afisha');
  const { reload } = d;
  const waiting = !!d.data?.updating;
  useEffect(() => {
    if (!waiting || d.loading) return;
    const t = window.setTimeout(reload, WAIT);
    return () => window.clearTimeout(t);
  }, [waiting, d.loading, reload]);
  // прошедшие сеансы уходят сами
  const [, tick] = useState(0);
  useEffect(() => {
    const go = () => tick((n) => n + 1);
    const t = window.setInterval(go, TICK);
    const off = onReturn(() => (go(), reload()));
    return () => (window.clearInterval(t), off());
  }, [reload]);
  return { ...d, data: isToday(d.data) ? d.data : null, waiting: waiting || (!!d.data && !isToday(d.data) && d.loading) };
}

// Сверху то, что человек и так хотел посмотреть, потом то, что идёт чаще. Отыгравшее сегодня внизу
function sorted(a: AfishaDay, place?: number) {
  return a.films
    .filter((f) => !place || f.places.some((p) => p.id === place))
    .map((f) => ({ f, s: sessionsOf(f, place) }))
    .sort((x, y) => Number(y.s.length > 0) - Number(x.s.length > 0) || Number(y.f.want) - Number(x.f.want) || y.s.length - x.s.length);
}

// Ряд на вкладке «Кино»
export function CinemaRail() {
  const nav = useNav();
  const { data } = useAfisha();
  const now = data ? sorted(data).filter((x) => x.s.length) : [];
  if (!data?.films.length) return null;
  return (
    <>
      <Sec title={tr('Сейчас в кино')} link={tr('Все {0}', data.films.length)} onClick={() => nav.push({ name: 'cinema' })} />
      {!now.length && <p className="note">{tr('Сегодня сеансов больше нет')}</p>}
      {now.length > 0 && (
        <div className="rail">
          {now.slice(0, 14).map(({ f, s }) => (
            <button key={f.id} className="tile" onClick={() => nav.push({ name: 'sessions', id: f.id })}>
              <Poster title={nameOf(f)} path={f.poster} big />
              <b lang={titleLang}>{nameOf(f)}</b>
              <span className="note">{tr('с {0}', s[0]!.time)}</span>
              {f.want && <span className="note row" style={{ gap: 4 }}><Icon name="want" size={14} />{tr('Хочу')}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Source({ a, href }: { a: AfishaDay; href: string }) {
  const at = a.at && new Date(Date.parse(a.at) + 5 * 3600_000).toISOString().slice(11, 16);
  return (
    <p className="note">
      {tr('Время и цены кинотеатр может поменять.')}{' '}{at && <>{tr('Обновлено в {0}.', at)}{' '}</>}<Out href={href}>{tr('Расписание: {0}', 'goldenpages.uz')}</Out>
    </p>
  );
}

// Ещё собирается, не собралось, не загрузилось: одно и то же на списке и на сеансах
function NoAfisha({ d }: { d: ReturnType<typeof useAfisha> }) {
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (d.waiting) return <><p className="note" role="status">{tr('Собираем расписание на сегодня. Это займёт минуту-две')}</p><Skeleton rows={6} /></>;
  if (d.loading) return <Skeleton rows={6} />;
  return (
    <Empty title={tr('Расписание не загрузилось')}>
      <p className="note">{tr('Здесь будут фильмы и сеансы в кинотеатрах Ташкента. Попробуем ещё раз через полчаса, а пока расписание есть на сайте')}</p>
      <button className="btn btn-main" onClick={() => openLink(AFISHA)}>{tr('Открыть сайт с афишей')}</button>
    </Empty>
  );
}

// Все фильмы, которые сегодня идут в Ташкенте
export function Cinema() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useAfisha();
  const [place, setPlace] = useParam<string>('place', '');
  const a = d.data;
  const places = [...new Map((a?.films ?? []).flatMap((f) => f.places).map((p) => [String(p.id), p.name])).entries()].sort((x, y) => x[1].localeCompare(y[1], 'ru'));
  const at = places.some(([id]) => id === place) ? place : ''; // кинотеатр из адреса сегодня может не работать
  return (
    <main className="screen">
      <div className="col">
        <h1>{tr('Сейчас в кино')}</h1>
        {a && <p className="note">{tr('Ташкент, сегодня, {0}', longDate(a.day))}</p>}
      </div>
      {!a?.films.length ? <NoAfisha d={d} /> : (
        <>
          <Chips label={tr('Кинотеатр')} value={at} options={[['', tr('Все кинотеатры')], ...places]} onChange={setPlace} />
          <div className="list">
            {sorted(a, Number(at) || undefined).map(({ f, s }) => (
              <button key={f.id} onClick={() => nav.push({ name: 'sessions', id: f.id })}>
                <Poster title={nameOf(f)} path={f.poster} w={48} />
                <span className="grow">
                  <b className="t16" lang={titleLang} style={{ display: 'block' }}>{nameOf(f)}</b>
                  <span className="note" style={{ display: 'block' }}>{!s.length ? tr('Сегодня сеансов больше нет') : at ? [...new Set(s.map((x) => x.time))].join(', ') : tr('{0}, ближайший в {1}', showings(s.length), s[0]!.time)}</span>
                  {(f.want || f.seen) && <span className="note row" style={{ gap: 4 }}><Icon name={f.want ? 'want' : 'watched'} size={14} />{f.want ? tr('Из «Хочу посмотреть»') : tr('Смотрел')}</span>}
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
          <Source a={a} href={AFISHA} />
        </>
      )}
    </main>
  );
}

// Где и во сколько идёт один фильм
export function Sessions({ id }: { id: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useAfisha();
  const { adding, add } = useAdding();
  const [pick, setPick] = useState<{ at: { id: number; name: string }; s: Session } | null>(null);
  const a = d.data;
  const f = a?.films.find((x) => x.id === id);
  if (!a?.films.length) return <main className="screen"><h1>{tr('Сеансы')}</h1><NoAfisha d={d} /></main>;
  if (!f) {
    return (
      <main className="screen">
        <h1>{tr('Сеансы')}</h1>
        <Empty title={tr('Сегодня этот фильм не идёт')}><button className="btn btn-main" onClick={() => nav.push({ name: 'cinema' })}>{tr('Посмотреть, что идёт')}</button></Empty>
      </main>
    );
  }
  const name = nameOf(f);
  const left = f.places.map((p) => ({ ...p, sessions: ahead(p.sessions) })).filter((p) => p.sessions.length);
  const about = [f.year, f.runtime && runtime(f.runtime), f.age].filter(Boolean).join(' · ');
  return (
    <>
      <main className="screen">
        <header className="top">
          <Poster title={name} path={f.poster} w={88} />
          <div className="col grow">
            <h1 lang={titleLang}>{name}</h1>
            {f.original && f.original !== name && <p className="note">{f.original}</p>}
            <p className="note">{about}</p>
            {f.genres.length > 0 && <p className="note">{f.genres.slice(0, 3).map(genre).join(', ')}</p>}
            {f.want && <p className="note row" style={{ gap: 4 }}><Icon name="want" size={14} />{tr('Из «Хочу посмотреть»')}</p>}
          </div>
        </header>
        {f.tmdbId && (
          <div className="list" aria-busy={adding}>
            <LinkRow icon="film" text={tr('О фильме')} note={tr('Оценка, актёры, трейлер')} onClick={() => adding || void add(() => api.addTmdb(f.tmdbId!), (work) => nav.push({ name: 'film', id: work }))} />
          </div>
        )}
        <p className="m">{tr('Ташкент, сегодня, {0}', longDate(a.day))}</p>
        {!left.length && <p className="note">{tr('Сегодня сеансов больше нет')}</p>}
        {left.map((p) => (
          <section key={p.id} className="col" style={{ gap: 8 }} aria-label={p.name}>
            <h2>{p.name}</h2>
            <div className="times">
              {p.sessions.map((s, i) => (
                <button key={i} aria-haspopup="dialog" onClick={() => setPick({ at: p, s })}>
                  <b className="t16">{s.time}</b>
                  {s.price != null && <span className="note">{sum(s.price)}</span>}
                  {(s.lang || (s.format && s.format !== '2D')) && <span className="note">{[s.format !== '2D' && s.format, s.lang && spoken(s.lang)].filter(Boolean).join(', ')}</span>}
                </button>
              ))}
            </div>
          </section>
        ))}
        <Source a={a} href={filmPage(f.id)} />
      </main>
      {pick && (
        <Actions title={`${pick.at.name}, ${pick.s.time}`} onClose={() => setPick(null)} items={[
          { text: tr('Позвать друга'), icon: 'share', onClick: () => (setPick(null), shareLink(filmPage(f.id), tr('Пойдём в кино? «{0}», {1}, {2} в {3}', name, pick.at.name, longDate(a.day), pick.s.time))) },
          { text: tr('Адрес и телефон кинотеатра'), icon: 'world', onClick: () => (setPick(null), openLink(placePage(pick.at.id))) },
        ]}>
          <p className="note">{[pick.s.hall, pick.s.format, pick.s.lang && spoken(pick.s.lang), pick.s.price != null && sum(pick.s.price)].filter(Boolean).join(' · ')}</p>
          <p className="note">{tr('Билеты в кассе или на сайте кинотеатра: через приложение их не купить')}</p>
        </Actions>
      )}
    </>
  );
}
const spoken = (l: 'uz' | 'en') => (l === 'uz' ? tr('на узбекском') : tr('на английском'));

// Строка на карточке фильма: идёт ли он сегодня
export function InCinema({ tmdbId }: { tmdbId: number | null | undefined }) {
  const nav = useNav();
  const d = useLoad(() => (api.demo || !tmdbId ? Promise.resolve(null) : forCard()), [tmdbId]);
  const f = isToday(d.data) ? d.data!.films.find((x) => x.tmdbId === tmdbId) : null;
  const s = f ? sessionsOf(f) : [];
  if (!f || !s.length) return null;
  const from = cheapest(s);
  return (
    <div className="list">
      <LinkRow icon="ticket" text={tr('Сегодня в кино')} note={from == null ? showings(s.length) : tr('{0}, от {1}', showings(s.length), sum(from))} onClick={() => nav.push({ name: 'sessions', id: f.id })} />
    </div>
  );
}
