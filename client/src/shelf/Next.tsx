import { useState } from 'react';
import { sizeOf, SIZES } from '@domain/bookSize.ts';
import { api, type MyBook } from '../api/index.ts';
import { pages } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { Actions, type Action } from '../ui/Actions.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Head } from './Head.tsx';
import { Standing } from './Spine.tsx';

export const SIZE_NAMES = ['< 150', '150–350', '350–500', '500+'];
export const ANY = SIZES.length;
const SHOWN = 40;

// «Дальше»: корешки на полке, первой стоит та, что человек сам поставил, под полкой — помощь с выбором
export function Next({ want }: { want: MyBook[] }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const [more, setMore] = useState<MyBook | null>(null);
  const add = () => nav.push({ name: 'search', kind: 'book', into: 'want' });
  const n = SIZES.map((_, i) => want.filter((b) => sizeOf(b.pages) === i).length);
  const items = (b: MyBook): Action[] => {
    const pinned = want[0]!.id === b.id && !!b.next;
    const put = (next: boolean, done: string) => () => (setMore(null), void act(() => api.markBook(b.id, { next }), done, () => api.markBook(b.id, { next: !next })));
    return [
      pinned
        ? { text: tr('Снять с первого места'), icon: 'close', onClick: put(false, tr('Книга снова в общем порядке')) }
        : { text: tr('Поставить первой'), icon: 'up', onClick: put(true, tr('Эта книга следующая')) },
      { text: tr('Убрать из «Хочу прочитать»'), icon: 'trash', onClick: () => (setMore(null), void act(() => api.removeBook(b.id), tr('Убрали из «Хочу прочитать»'))) },
    ];
  };
  return (
    <>
      <Head title={tr('Дальше')} n={want.length} onAll={want.length ? () => nav.push({ name: 'library', shelf: 'want' }) : undefined} add={tr('Добавить в «Хочу прочитать»')} onAdd={add} />
      {!want.length && <p className="note">{tr('Книги, которые хочешь прочитать, встанут здесь корешками')}</p>}
      {want.length > 0 && (
        <Standing
          books={want.slice(0, SHOWN)}
          note={(b) => [b.next && b === want[0] && tr('Следующая'), b.pages && pages(b.pages)].filter(Boolean).join(' · ')}
          action={(b) => (
            <span className="row" style={{ gap: 0 }}>
              <button className="btn small" disabled={busy} onClick={() => void act(() => api.setBook(b.id, { status: 'in_progress' }), tr('Теперь ты читаешь эту книгу'), () => api.setBook(b.id, { status: 'want' }))}>{tr('Читать')}</button>
              <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Ещё: {0}', b.title)} aria-haspopup="dialog" onClick={() => setMore(b)}><Icon name="more" /></button>
            </span>
          )}
        />
      )}
      {want.length > 1 && (
        <div className="chips" role="group" aria-label={tr('Подобрать книгу')}>
          <button className="chip" onClick={() => nav.push({ name: 'size', size: ANY })}><span>{tr('Случайная')}</span></button>
          {SIZE_NAMES.map((name, i) => n[i]! > 0 && <button key={i} className="chip" onClick={() => nav.push({ name: 'size', size: i })}><span>{tr('{0} стр.', name)}<b>{n[i]}</b></span></button>)}
        </div>
      )}
      {more && <Actions title={more.title} onClose={() => setMore(null)} items={items(more)} />}
    </>
  );
}
