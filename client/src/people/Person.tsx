import { useState } from 'react';
import { api, type PersonPage } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural, rating as fmt } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Bars } from '../ui/Bars.tsx';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, GridSkeleton, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { CardItem, Face, FollowButton, Moderate, PersonRow } from './bits.tsx';

// Чужой профиль, и свой таким, каким его видят другие
export function Person({ handle }: { handle: string }) {
  const nav = useNav();
  const [more, setMore] = useState(false);
  const d = useLoad(() => api.people.page(handle), [handle]);
  const diary = usePages((offset) => api.people.diary(handle, offset), [handle]);
  useChrome({ back: nav.pop });
  const p = d.data;
  if (!p) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}</main>;
  const most = Math.max(0, ...p.scale);
  return (
    <main className="screen">
      <div className="row roomy" style={{ gap: 16 }}>
        <Face who={p} size={80} />
        <div className="grow col">
          <h1 className={p.name.length > 14 ? 't20' : 't24'}>{p.name}</h1>
          <p className="note">@{p.handle}{p.back && ` · ${tr('читает тебя')}`}</p>
        </div>
        {!p.mine && <button className="ib edge" style={{ marginBottom: 'auto', marginTop: -4 }} aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" /></button>}
      </div>
      {p.bio && <p className="t16">{p.bio}</p>}
      <div className="nums">
        <button onClick={() => nav.push({ name: 'personFilms', handle, who: p.name })}><b>{num(p.films)}</b>{plural(p.films, 'фильм', 'фильма', 'фильмов')}</button>
        <button onClick={() => nav.push({ name: 'follows', handle, side: 'followers' })}><b>{num(p.followers)}</b>{plural(p.followers, 'подписчик', 'подписчика', 'подписчиков')}</button>
        <button onClick={() => nav.push({ name: 'follows', handle, side: 'following' })}><b>{num(p.following)}</b>{plural(p.following, 'подписка', 'подписки', 'подписок')}</button>
      </div>
      <div className="btns">
        {p.mine ? <button className="btn" onClick={() => nav.push({ name: 'open' })}>{tr('Изменить профиль')}</button> : <FollowButton main who={p} follow={p.follow} back={p.back} />}
      </div>
      {p.match && <Match m={p.match} />}
      {p.favorites.length > 0 && (
        <>
          <Sec title={tr('Любимые фильмы')} />
          <div className="grid four">{p.favorites.map((w) => <FilmTile key={w.id} w={w} bare><></></FilmTile>)}</div>
        </>
      )}
      {most > 0 && (
        <div className="card">
          <b>{tr('Оценки')}</b>
          <Bars counts={p.scale} say={tr('Оценки')} />
        </div>
      )}
      {p.reviews + p.lists > 0 && <div className="list">
        {p.lists > 0 && <LinkRow icon="list" text={tr('Списки')} note={num(p.lists)} onClick={() => nav.push({ name: 'lists', handle, who: p.name })} />}
        {p.reviews > 0 && <LinkRow icon="review" text={tr('Рецензии')} note={num(p.reviews)} onClick={() => nav.push({ name: 'personReviews', handle, who: p.name })} />}
      </div>}
      {!!diary.items?.length && <Sec title={tr('Дневник')} />}
      {diary.items?.map((c) => <CardItem key={c.id} c={c} person={false} />)}
      {diary.error && !diary.items ? <ErrorBox error={diary.error} retry={diary.reload} /> : null}
      {diary.items?.length === 0 && p.films === 0 && <Empty title={tr('Записей пока нет')}><p className="note">{tr('Здесь появится дневник, когда человек запишет первый фильм или книгу')}</p></Empty>}
      {diary.tail}
      {more && <Moderate what={{ type: 'user', id: handle }} who={p} onClose={() => setMore(false)} onBlocked={nav.pop} />}
    </main>
  );
}

function Match({ m }: { m: NonNullable<PersonPage['match']> }) {
  if (m.percent == null) return m.common > 0 ? <p className="note">{tr('Общих оценок {0}. Близость вкуса видно от {1}', num(m.common), m.need)}</p> : null;
  return (
    <section className="card" aria-label={tr('Близость вкуса')}>
      <div className="row roomy" style={{ alignItems: 'baseline' }}>
        <span className="t56">{m.percent}%</span>
        <span className="note grow">{tr('близость вкуса, общих оценок {0}', num(m.common))}</span>
      </div>
      {m.loved.length > 0 && (
        <>
          <b>{tr('Любите оба')}</b>
          <div className="grid">{m.loved.map((w) => <FilmTile key={w.id} w={w}><span className="note">{w.year}</span></FilmTile>)}</div>
        </>
      )}
      {m.dispute && <p className="note">{tr('Главный спор: «{0}», ты {1}, а здесь {2}', m.dispute.title, fmt(m.dispute.mine), fmt(m.dispute.theirs))}</p>}
    </section>
  );
}

export function PersonFilms({ handle, who }: { handle: string; who: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.people.films(handle, offset), [handle]);
  return (
    <main className="screen">
      <div className="col"><h1>{tr('Фильмы')}</h1><p className="note">{who}</p></div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.items?.length === 0 && <Empty title={tr('Фильмов пока нет')}><p className="note">{tr('Здесь будут фильмы, которые этот человек посмотрел')}</p></Empty>}
      <div className="grid">{d.items?.map((w) => <FilmTile key={w.id} w={w} />)}</div>
      {d.tail}
    </main>
  );
}

export function PersonReviews({ handle, who }: { handle: string; who: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.people.reviews(handle, offset), [handle]);
  return (
    <main className="screen">
      <div className="col"><h1>{tr('Рецензии')}</h1><p className="note">{who}</p></div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.items?.length === 0 && <Empty title={tr('Рецензий пока нет')}><p className="note">{tr('Здесь будет всё, что этот человек написал о фильмах и книгах')}</p></Empty>}
      {d.items?.map((c) => <CardItem key={c.id} c={c} person={false} />)}
      {d.tail}
    </main>
  );
}

export function Follows({ handle, side }: { handle: string; side: 'followers' | 'following' }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.people.side(handle, side, offset), [handle, side]);
  return (
    <main className="screen">
      <h1>{side === 'followers' ? tr('Подписчики') : tr('Подписки')}</h1>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.items?.length === 0 && <Empty title={tr('Пока никого')}><p className="note">{side === 'followers' ? tr('Здесь будут те, кто подпишется на этот профиль') : tr('Здесь будут те, на кого этот человек подпишется')}</p><button className="btn" onClick={() => nav.push({ name: 'people' })}>{tr('Найти людей')}</button></Empty>}
      {!!d.items?.length && <div className="list">{d.items.map((p) => <PersonRow key={p.handle} p={p} />)}</div>}
      {d.tail}
    </main>
  );
}
