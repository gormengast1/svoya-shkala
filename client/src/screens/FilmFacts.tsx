import { useState, type ReactNode } from 'react';
import { themesOf } from '@domain/themes.ts';
import type { Job } from '@domain/filmFacts.ts';
import type { Facts, WorkCard } from '../api/index.ts';
import { country, fullDate, genre, num } from '../format.ts';
import { lang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { openLink } from '../tg.ts';
import { Chips, Out, Sec } from '../ui/Bits.tsx';
import { posterUrl } from '../ui/Poster.tsx';
import { TmdbFilms } from '../ui/TmdbRail.tsx';

export const JOB: Record<Job | 'cast', string> = {
  cast: tr('Актёр'), creator: tr('Создатели'), director: tr('Режиссёр'), writer: tr('Сценарий'), producer: tr('Продюсеры'), camera: tr('Оператор'), editor: tr('Монтаж'),
  music: tr('Музыка'), design: tr('Художники'), costume: tr('Костюмы'), sound: tr('Звук'), effects: tr('Эффекты'),
};
const HOW = { sub: tr('по подписке'), free: tr('бесплатно'), rent: tr('аренда'), buy: tr('покупка') };
const theme = (t: string) => tr(`t:${t}`).replace(/^t:/, '');

let names: Intl.DisplayNames | null = null;
const language = (code: string) => {
  try {
    names ??= new Intl.DisplayNames([lang], { type: 'language' });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
};
const money = (n: number) => (n >= 1e6 ? tr('${0} млн', num(Math.round(n / 1e5) / 10)) : `$${num(n)}`);

function Photo({ path, name }: { path: string | null; name: string }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="ph">
      {path && !bad ? <img src={posterUrl(path, 'w185')!} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} /> : <b aria-hidden="true">{name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</b>}
    </span>
  );
}

const TABS = [['cast', tr('Актёры')], ['crew', tr('Команда')], ['about', tr('Подробности')], ['dates', tr('Премьеры')]] as const;
type Tab = (typeof TABS)[number][0];

// Актёры, команда, подробности и премьеры: четыре вкладки, как на странице фильма в Letterboxd
export function FilmFacts({ f, c }: { f: Facts; c: WorkCard }) {
  const nav = useNav();
  const w = c.work;
  const about: [string, ReactNode][] = ([
    [tr('Жанры'), w.genres?.map(genre).join(', ')],
    [tr('Темы'), themesOf(w.keywords ?? []).map(theme).join(', ')],
    [tr('Страны'), w.countries?.map(country).join(', ')],
    [tr('Язык оригинала'), f.original && language(f.original)],
    [tr('Говорят на'), f.spoken.length > 1 && f.spoken.map(language).join(', ')],
    [tr('Студии'), f.studios.join(', ')],
    [tr('Бюджет'), f.budget && money(f.budget)],
    [tr('Сборы'), f.revenue && money(f.revenue)],
    [tr('Другие названия'), f.titles.join(', ')],
  ] as [string, ReactNode][]).filter(([, v]) => v);
  const tabs = TABS.filter(([t]) => (t === 'cast' ? f.cast.length : t === 'crew' ? f.crew.length : t === 'about' ? about.length : f.releases.length));
  const [picked, setTab] = useState<Tab>('cast');
  const [all, setAll] = useState(false);
  const tab = tabs.some(([t]) => t === picked) ? picked : tabs[0]?.[0];
  if (!tab) return null;
  return (
    <section className="col" style={{ gap: 12 }}>
      <Chips label={tr('Подробности')} value={tab} options={tabs} onChange={setTab} />
      {tab === 'cast' && (
        <>
          <div className={all ? 'grid' : 'rail'}>
            {(all ? f.cast : f.cast.slice(0, 12)).map((p, i) => (
              <button key={`${p.id}${i}`} className="tile" onClick={() => nav.push({ name: 'star', id: p.id })}>
                <Photo path={p.photo} name={p.name} />
                <span className="m two">{p.name}</span>
                {p.role && <span className="note two">{p.role}</span>}
              </button>
            ))}
          </div>
          {!all && f.cast.length > 12 && <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(true)}>{tr('Все актёры, {0}', f.cast.length)}</button>}
        </>
      )}
      {tab === 'crew' && (
        <dl className="facts">
          {f.crew.map((g) => (
            <div key={g.job}>
              <dt>{JOB[g.job]}</dt>
              <dd>{g.people.map((p) => <button key={p.id} onClick={() => nav.push({ name: 'star', id: p.id })}>{p.name}</button>)}</dd>
            </div>
          ))}
        </dl>
      )}
      {tab === 'about' && <dl className="facts">{about.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {tab === 'dates' && <dl className="facts">{f.releases.map((r) => <div key={r.country}><dt>{country(r.country)}</dt><dd>{fullDate(r.date)}{r.age && <span className="age">{r.age}</span>}</dd></div>)}</dl>}
    </section>
  );
}

export function Watch({ w }: { w: NonNullable<Facts['watch']> }) {
  return (
    <>
      <Sec title={tr('Где смотреть')} />
      <div className="list">
        {w.on.slice(0, 6).map((p) => (
          <button key={p.name} onClick={() => openLink(w.link)}>
            {p.logo ? <img className="logo" src={posterUrl(p.logo, 'w92')!} alt="" width={40} height={40} loading="lazy" /> : <span className="logo" />}
            <span className="grow"><b className="t16" style={{ display: 'block' }}>{p.name}</b><span className="note">{p.how.map((h) => HOW[h]).join(', ')}</span></span>
          </button>
        ))}
      </div>
      <p className="note">{w.country === 'UZ' ? tr('Узбекистан.') : tr('По Узбекистану данных нет, это {0}.', country(w.country))}{' '}{tr('Данные JustWatch')}</p>
    </>
  );
}

export function Around({ f, tmdbId, kind = 'film' }: { f: Facts; tmdbId: number | null; kind?: 'film' | 'series' }) {
  const set = f.collection;
  return (
    <>
      {set && (
        <>
          <Sec title={set.name} />
          <p className="note" style={{ marginBottom: -4 }}>{tr('Смотрел {0} из {1}', set.films.filter((x) => x.seen).length, set.films.length)}</p>
          <TmdbFilms items={set.films} />
        </>
      )}
      {f.similar.length > 0 && (
        <>
          <Sec title={tr('Похожие')} />
          <TmdbFilms items={f.similar} kind={kind} />
        </>
      )}
      {tmdbId && (
        <p className="note">
          {tr('Подробнее:')}{' '}<Out href={`https://www.themoviedb.org/${kind === 'series' ? 'tv' : 'movie'}/${tmdbId}`}>TMDB</Out>{f.imdb && <>, <Out href={`https://www.imdb.com/title/${f.imdb}/`}>IMDb</Out></>}
        </p>
      )}
    </>
  );
}
