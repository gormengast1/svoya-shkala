import { useState } from 'react';
import { api, type TrashItem } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { longDate } from '../format.ts';
import type { IconName } from '../icons-data.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct, when } from '../people/bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';

const WHAT: Record<TrashItem['kind'], [IconName, string]> = {
  entry: ['diary', tr('Запись')],
  review: ['review', tr('Рецензия')],
  note: ['comment', tr('Цитата или заметка')],
  book: ['book', tr('Книга из библиотеки')],
  comment: ['comment', tr('Ответ на рецензию')],
  list: ['list', tr('Список')],
  shelf: ['list', tr('Полка')],
};

// Недавно удалённое: всё, что убрал сам, лежит здесь 30 дней
export function Trash() {
  const nav = useNav();
  const { busy, act } = useAct();
  const [sure, setSure] = useState(false);
  const d = usePages((offset) => api.trash.all(offset), []);
  useChrome({ back: nav.pop });
  const back = (t: TrashItem) => void act(() => (t.kind === 'list' || t.kind === 'shelf' ? api.lists.restore(t.id) : api.trash.restore(t.id)), tr('Вернули: {0}', t.title));
  return (
    <main className="screen">
      <h1>{tr('Удалённое')}</h1>
      <p className="note">{tr('Лежит здесь 30 дней, потом стирается. Чужие лайки и ответы на рецензию вместе с ней не вернутся.')}</p>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />)}
      {d.items?.length === 0 && (
        <Empty title={tr('Здесь пусто')}>
          <p className="note">{tr('Удалишь запись, рецензию, цитату, книгу или список, и их можно будет вернуть отсюда')}</p>
          <button className="btn" onClick={() => nav.push({ name: 'diary' })}>{tr('Открыть дневник')}</button>
        </Empty>
      )}
      {!!d.items?.length && (
        <div className="list">
          {d.items.map((t) => (
            <div key={t.id} className="wrap">
              <Icon name={WHAT[t.kind][0]} />
              <span className="col grow">
                <b className="t16">{t.title}</b>
                <span className="note">{[WHAT[t.kind][1], t.on && longDate(t.on)].filter(Boolean).join(', ')}</span>
                {t.text && <span className="two">{t.text}</span>}
                <span className="note">{tr('Удалено: {0}', when(t.at))}</span>
              </span>
              <button className="btn small" disabled={busy} aria-label={tr('Вернуть: {0}', t.title)} onClick={() => back(t)}>{tr('Вернуть')}</button>
            </div>
          ))}
        </div>
      )}
      {d.tail}
      {!!d.items?.length && (sure ? (
        <div className="card" role="alert">
          <p>{tr('Всё, что здесь лежит, сотрётся насовсем. Вернуть будет нельзя.')}</p>
          <div className="btns">
            <button className="btn btn-main" disabled={busy} onClick={() => void act(() => api.trash.clear(), tr('Удалённое стёрто')).then((ok) => ok && setSure(false))}>{tr('Стереть насовсем')}</button>
            <button className="btn" onClick={() => setSure(false)}>{tr('Оставить')}</button>
          </div>
        </div>
      ) : <button className="btn" onClick={() => setSure(true)}>{tr('Стереть всё')}</button>)}
    </main>
  );
}
