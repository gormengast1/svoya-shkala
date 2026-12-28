import { useEffect } from 'react';
import { api, type Notice } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { Face, FollowButton, when } from './bits.tsx';

const said = (n: Notice) => (n.kind === 'follow' ? tr('Новая подписка на тебя') : n.kind === 'like' ? tr('Нравится твоя рецензия: {0}', n.title ?? '') : tr('Ответ на рецензию: {0}', n.title ?? ''));

export function Notices() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.people.notices(), []);
  // Прочитано, когда человек их увидел; точка на профиле погаснет при возврате. Отмечаем и при пустом
  // списке: подписался и отписался, строки уже нет, а точка горела бы вечно
  const shown = !!d.data;
  useEffect(() => {
    if (shown) return () => void api.people.seen().then(bump, () => {});
  }, [shown]);
  return (
    <main className="screen">
      <h1>{tr('Уведомления')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.data?.items.length === 0 && <Empty title={tr('Пока тихо')}><p className="note">{tr('Здесь будут подписки, лайки и ответы на твои рецензии')}</p></Empty>}
      {!!d.data?.items.length && (
        <div className="list">
          {d.data.items.map((n, i) => (
            <div key={i}>
              <button className="row grow" style={{ minHeight: 44 }} onClick={() => nav.push(n.kind !== 'follow' && n.reviewId ? { name: 'review', id: n.reviewId } : { name: 'person', handle: n.who.handle })}>
                <Face who={n.who} />
                <span className="col grow" style={{ gap: 0 }}>
                  <span className="row" style={{ gap: 8 }}><b className="ell">{n.who.name}</b>{!n.seen && <i className="dot" role="img" aria-label={tr('новое')} />}</span>
                  <span className="note">{said(n)} · {when(n.at)}</span>
                  {n.body && <span className="two">{n.body}</span>}
                </span>
              </button>
              {n.kind === 'follow' && !n.follow && <FollowButton who={n.who} follow={false} back />}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
