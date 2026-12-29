import { api, type Me } from '../api/index.ts';
import { resetDemo } from '../api/demo.ts';
import { and, books, dayLabel, films, num, plural, rating, shows } from '../format.ts';
import { cardOf, useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Bars } from '../ui/Bars.tsx';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Marks } from '../ui/Marks.tsx';
import { authorOf, Poster } from '../ui/Poster.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { CountriesCard } from './Countries.tsx';
import { Face } from '../people/bits.tsx';
import { titleLang, tr } from '../i18n.ts';

export function Profile({ me }: { me: Me }) {
  const nav = useNav();
  const d = useLoad(async () => {
    const [profile, scale] = await Promise.all([api.profile(), api.scale()]);
    return { ...profile, scale };
  }, [], 'me');
  const social = useLoad(() => (api.demo ? Promise.resolve(null) : api.people.me()), [], 'social');
  const s = social.data;
  const year = new Date().getFullYear();
  const p = d.data;
  const now = p?.years.find((y) => y.year === year)?.n ?? 0;
  const read = p?.years.find((y) => y.year === year)?.books ?? 0;
  const counts = p?.scale.counts ?? [];
  const most = Math.max(0, ...counts);

  return (
    <main className="screen">
      <div className="row roomy" style={{ gap: 16 }}>
        <Face who={{ name: s?.name ?? me.name, photo: s?.open && s.showPhoto ? s.photo : null }} size={80} />
        <div className="grow">
          <h1 className="t24">{s?.name ?? me.name}</h1>
          {s?.open && <p className="note">@{s.handle}</p>}
          {p && <p className="note">{tr('В {0} году: {1}', year, and([films(now), read > 0 && books(read)]))}</p>}
        </div>
        <button className="ib edge" style={{ marginBottom: 'auto', marginTop: -4 }} aria-label={tr('Настройки')} onClick={() => nav.push({ name: 'settings' })}><Icon name="settings" /></button>
      </div>

      {!p && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />)}
      {p && (
        <>
          <div className="nums">
            <button onClick={() => nav.push({ name: 'films' })}><b>{num(p.counts.films)}</b>{tr('посмотрел')}</button>
            <button onClick={() => nav.push({ name: 'want' })}><b>{num(p.counts.want)}</b>{tr('хочу')}</button>
            <button onClick={() => nav.push({ name: 'films', rating: 5 })}><b>{num(counts[9] ?? 0)}</b>{plural(counts[9] ?? 0, 'пятёрка', 'пятёрки', 'пятёрок')}</button>
          </div>

          <MyDiary year={year} />

          {s && !s.open && (
            <div className="card">
              <h2>{tr('Смотри вместе с другими')}</h2>
              <p className="note">{tr('Подписки, лента, лайки и ответы на рецензии. Сейчас тебя не видит никто, решаешь ты.')}</p>
              <div className="btns"><button className="btn btn-main" onClick={() => nav.push({ name: 'open' })}>{tr('Открыть профиль')}</button></div>
            </div>
          )}
          {s?.open && (
            <div className="list">
              <LinkRow icon="profile" text={tr('Как меня видят')} note={`${num(s.followers)} ${plural(s.followers, 'подписчик', 'подписчика', 'подписчиков')}, ${num(s.following)} ${plural(s.following, 'подписка', 'подписки', 'подписок')}`} onClick={() => nav.push({ name: 'person', handle: s.handle! })} />
            </div>
          )}

          <Sec title={tr('Любимые фильмы')} />
          {p.favorites.length > 0 ? (
            <div className="grid four">{p.favorites.map((w) => <FilmTile key={w.id} w={w} bare>{null}</FilmTile>)}</div>
          ) : (
            <p className="note">{tr('Выбери до четырёх: открой фильм, нажми «…» и отметь «В любимые»')}</p>
          )}

          {most > 0 && (
            <div className="card">
              <div className="row">
                <b className="grow">{tr('Оценки')}</b>
                {p.scale.mean != null && <span className="note">{tr('в среднем {0}', rating(Math.round(p.scale.mean * 10) / 10))}</span>}
              </div>
              <Bars counts={counts} onPick={(r) => nav.push({ name: 'films', rating: r })} />
              <span className="note">{tr('Чаще всего ты ставишь {0}: {1}', rating((counts.indexOf(most) + 1) / 2), films(most))}</span>
            </div>
          )}

          <CountriesCard />

          <div className="list">
            {!!p.counts.series && <LinkRow icon="play" text={tr('Сериалы')} note={shows(p.counts.series)} onClick={() => nav.push({ name: 'shows', status: 'in_progress' })} />}
            {p.counts.books > 0 && <LinkRow icon="book" text={tr('Прочитанные книги')} note={books(p.counts.books)} onClick={() => nav.push({ name: 'library', shelf: 'done' })} />}
            <LinkRow icon="like" text={tr('Нравится')} note={films(p.counts.liked)} onClick={() => nav.push({ name: 'films', liked: true })} />
            <LinkRow icon="review" text={tr('Рецензии')} note={num(p.counts.reviews)} onClick={() => nav.push({ name: 'reviews' })} />
            {!api.demo && <LinkRow icon="list" text={tr('Списки')} onClick={() => nav.push({ name: 'lists' })} />}
            <LinkRow icon="upload" text={tr('Перенести из Letterboxd')} onClick={() => nav.push({ name: 'import' })} />
          </div>
        </>
      )}

      {api.demo && (
        <div className="card">
          <p className="note">{tr('Это демо: записи хранятся только в этом браузере')}</p>
          <div className="btns"><button className="btn" onClick={() => (resetDemo(), location.reload())}>{tr('Сбросить демо')}</button></div>
        </div>
      )}
    </main>
  );
}

// Дневник живёт здесь: последние записи, весь список, календарь и итоги
function MyDiary({ year }: { year: number }) {
  const nav = useNav();
  const d = useLoad(async () => (await api.diary({ limit: 12 })).items, [], 'recent');
  const items = [...api.pendingDiary(), ...(d.data ?? [])].slice(0, 12);
  return (
    <>
      <Sec title={tr('Дневник')} link={items.length > 0 ? tr('Весь дневник') : undefined} onClick={() => nav.push({ name: 'diary' })} />
      {items.length > 0 ? (
        <div className="rail">
          {items.map((e) => (
            <button key={e.id} className="tile" onClick={() => nav.push(cardOf(e, e.workId))}>
              <Poster title={e.title} path={e.poster} author={authorOf(e)} big />
              <b lang={titleLang}>{e.title}</b>
              <Marks rating={e.rating} liked={e.liked} size={12} />
              {e.watchedOn && <span className="note">{dayLabel(e.watchedOn)}</span>}
            </button>
          ))}
        </div>
      ) : d.data && <p className="note">{tr('Здесь будет всё, что ты посмотрел и прочитал, по дням')}</p>}
      <div className="list">
        <LinkRow icon="calendar" text={tr('Календарь')} note={tr('Месяц с постерами по дням')} onClick={() => nav.push({ name: 'diary', view: 'days' })} />
        <LinkRow icon="chart" text={tr('Итоги {0}', year)} onClick={() => nav.push({ name: 'recap', year })} />
      </div>
    </>
  );
}
