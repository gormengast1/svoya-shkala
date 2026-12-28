import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { titleLang, tr } from '../i18n.ts';
import { cardOf, useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { authorOf, Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { CardItem } from './bits.tsx';

// На главной: что нового у тех, на кого подписан
export function Friends() {
  const nav = useNav();
  const d = useLoad(() => api.people.feed(0), [], 'friends');
  if (!d.data) return null; // нет связи с лентой: остальная главная важнее
  const items = d.data.items;
  return (
    <>
      <Sec title={tr('Новое у друзей')} link={items.length > 0 ? tr('Лента') : undefined} onClick={() => nav.push({ name: 'feed' })} />
      {items.length > 0 ? (
        <div className="rail">
          {items.slice(0, 12).map((c) => (
            <button key={c.id} className="tile" onClick={() => nav.push(c.review ? { name: 'review', id: c.review.id } : cardOf(c, c.workId))}>
              <Poster title={c.title} path={c.poster} author={authorOf(c)} big />
              <b lang={titleLang}>{c.title}</b>
              <Marks rating={c.rating} liked={c.liked} review={!!c.review} size={12} />
              <span className="note ell" style={{ maxWidth: '100%' }}>{c.who.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="list"><LinkRow icon="users" text={tr('Найти людей')} note={tr('Подпишись, и здесь появятся их фильмы')} onClick={() => nav.push({ name: 'people' })} /></div>
      )}
    </>
  );
}

export function Feed() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.people.feed(offset), []);
  return (
    <main className="screen">
      <div className="row">
        <h1 className="grow">{tr('Лента')}</h1>
        <button className="ib" style={{ margin: '-4px -12px -4px 0' }} aria-label={tr('Найти людей')} onClick={() => nav.push({ name: 'people' })}><Icon name="search" /></button>
      </div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />)}
      {d.items?.length === 0 && (
        <Empty title={tr('Пока тихо')}>
          <p className="note">{tr('Здесь будут записи тех, на кого ты подпишешься')}</p>
          <button className="btn btn-main" onClick={() => nav.push({ name: 'people' })}>{tr('Найти людей')}</button>
        </Empty>
      )}
      {d.items?.map((c) => <CardItem key={c.id} c={c} />)}
      {d.tail}
    </main>
  );
}
