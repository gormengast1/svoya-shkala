import { useState } from 'react';
import { api } from '../api/index.ts';
import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Sec } from '../ui/Bits.tsx';
import { Marks } from '../ui/Marks.tsx';
import { ListRow } from '../lists/bits.tsx';
import { CardItem, Face } from './bits.tsx';

// На карточке: что поставили те, на кого подписан, и рецензии остальных
export function WorkPeople({ id }: { id: string }) {
  const nav = useNav();
  const d = useLoad(() => api.people.ofWork(id), [id]);
  const [all, setAll] = useState(false);
  if (!d.data) return null; // не ответило: карточка полна и без этого
  const { friends, reviews, lists } = d.data;
  return (
    <>
      {friends.length > 0 && (
        <>
          <Sec title={tr('У друзей')} />
          <div className="rail">
            {friends.map((c) => (
              <button key={c.id} className="pal" onClick={() => nav.push(c.review ? { name: 'review', id: c.review.id } : { name: 'person', handle: c.who.handle })}>
                <Face who={c.who} size={56} />
                <span className="ell">{c.who.name}</span>
                <Marks rating={c.rating} liked={c.liked} review={!!c.review} size={12} />
              </button>
            ))}
          </div>
        </>
      )}
      {reviews.length > 0 && (
        <>
          <Sec title={tr('Рецензии')} link={!all && reviews.length > 3 ? tr('Ещё {0}', num(reviews.length - 3)) : undefined} onClick={() => setAll(true)} />
          {(all ? reviews : reviews.slice(0, 3)).map((c) => <CardItem key={c.id} c={c} film={false} />)}
        </>
      )}
      {lists.length > 0 && (
        <>
          <Sec title={tr('В списках')} />
          <div className="list">{lists.map((l) => <ListRow key={l.id} l={l} author />)}</div>
        </>
      )}
    </>
  );
}
