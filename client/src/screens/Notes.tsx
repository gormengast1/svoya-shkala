import { useState } from 'react';
import { api, type BookNote } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { Actions } from '../ui/Actions.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { NoteRow, NoteSheet } from './NoteSheet.tsx';

// Все цитаты и заметки, новые сверху
export function Notes() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.notes.all(offset), []);
  const [on, setOn] = useState<BookNote | null>(null);
  const [edit, setEdit] = useState(false);
  const close = () => (setOn(null), setEdit(false));
  return (
    <>
      <main className="screen">
        <h1>{tr('Цитаты')}</h1>
        {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
        {d.items?.length === 0 && <Empty title={tr('Цитат пока нет')}><p className="note">{tr('Открой книгу и нажми «Сохранить цитату или мысль»')}</p><button className="btn" onClick={() => nav.push({ name: 'library' })}>{tr('Открыть библиотеку')}</button></Empty>}
        {!!d.items?.length && <div className="list">{d.items.map((n) => <NoteRow key={n.id} n={n} book onClick={() => setOn(n)} />)}</div>}
        {d.tail}
      </main>
      {on && !edit && (
        <Actions title={on.title} onClose={close} items={[
          { text: tr('Изменить'), icon: 'pencil', onClick: () => setEdit(true) },
          { text: tr('К карточке книги'), icon: 'book', onClick: () => (close(), nav.push({ name: 'book', id: on.workId })) },
        ]} />
      )}
      {on && edit && <NoteSheet book={{ id: on.workId, title: on.title, page: 0 }} old={on} onClose={close} />}
    </>
  );
}
