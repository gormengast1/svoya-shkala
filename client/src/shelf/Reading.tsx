import { useRef, useState } from 'react';
import { api, type MyBook, type Shelf } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { OpenBook } from '../reader/OpenBook.tsx';
import { Actions, type Action } from '../ui/Actions.tsx';
import { PageLine, Progress } from '../ui/BookBits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { useToast } from '../ui/Toast.tsx';
import { ReadButtons } from './ReadButtons.tsx';
import { timer } from './timer.ts';

// Что читаешь сейчас: книги листаются вбок, кнопки относятся к той, что на экране
export function Reading({ books, speed, onNote }: { books: MyBook[]; speed: number | null; onNote: (b: MyBook) => void }) {
  const nav = useNav();
  const toast = useToast();
  const { act } = useAct();
  const [at, setAt] = useState(0);
  const [more, setMore] = useState(false);
  const deck = useRef<HTMLDivElement>(null);
  const b = books[Math.min(at, books.length - 1)]!;

  function move(status: Shelf, done: string) {
    setMore(false);
    void act(() => api.setBook(b.id, { status }), done, () => api.setBook(b.id, { status: 'in_progress' }));
  }
  function reset() {
    setMore(false);
    const was = timer.of(b.id)!;
    timer.drop(b.id);
    toast({ text: tr('Время сброшено'), action: { text: tr('Вернуть'), onClick: () => timer.set(b.id, was) } });
  }
  const items = (): Action[] => [
    { text: tr('Дочитал'), icon: 'check', onClick: () => (setMore(false), nav.log(b.id)) },
    { text: tr('Сохранить цитату или мысль'), icon: 'comment', onClick: () => (setMore(false), onNote(b)) },
    ...(timer.of(b.id) ? [{ text: tr('Сбросить время'), icon: 'rewatch', onClick: reset } as const] : []),
    { text: tr('Вернуть в «Хочу прочитать»'), icon: 'want', onClick: () => move('want', tr('Вернули в «Хочу прочитать»')) },
    { text: tr('Отложить на время'), icon: 'clock', onClick: () => move('paused', tr('Отложили')) },
  ];

  return (
    <div className="now">
      <div className="deck" ref={deck} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {books.map((x) => (
          <button key={x.id} className="top" onClick={() => nav.push({ name: 'book', id: x.id })} onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'start' })}>
            <Poster title={x.title} path={x.poster} author={x.directors?.join(', ') ?? ''} big w={132} />
            <span className="col grow" style={{ gap: 8, alignSelf: 'stretch' }}>
              <span className="serif t20 deck-t" lang={titleLang}>{x.title}</span>
              <span className="note two">{x.directors?.join(', ')}</span>
              <span className="grow" />
              <Progress b={x} />
              <PageLine b={x} time speed={speed} />
            </span>
          </button>
        ))}
      </div>
      {books.length > 1 && <span className="deck-n" aria-hidden="true">{books.map((x) => <i key={x.id} className={x === b ? 'on' : undefined} />)}</span>}
      <OpenBook key={b.id} id={b.id} />
      <ReadButtons id={b.id}>
        <button className="ib" aria-label={tr('Ещё: {0}', b.title)} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" /></button>
      </ReadButtons>
      {more && <Actions title={b.title} onClose={() => setMore(false)} items={items()} />}
    </div>
  );
}
