import { useRef, useState } from 'react';
import { api, type MyBook, type Shelf } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { OpenBook } from '../reader/OpenBook.tsx';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { PageLine, Progress } from '../ui/BookBits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { useToast } from '../ui/Toast.tsx';

// Что читаешь сейчас: книги листаются вбок, кнопки относятся к той, что на экране
export function Reading({ books, onNote }: { books: MyBook[]; onNote: (b: MyBook) => void }) {
  const nav = useNav();
  const toast = useToast();
  const [at, setAt] = useState(0);
  const [more, setMore] = useState(false);
  const deck = useRef<HTMLDivElement>(null);
  const b = books[Math.min(at, books.length - 1)]!;

  async function move(status: Shelf, done: string) {
    setMore(false);
    const { id } = b;
    try {
      await api.setBook(id, { status });
      haptic.select();
      const undo = () => void api.setBook(id, { status: 'in_progress' }).then(bump, () => (haptic.fail(), toast({ bad: true, text: tr('Не получилось вернуть') })));
      toast({ text: done, action: { text: tr('Вернуть'), onClick: undo } });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    }
    bump();
  }

  return (
    <div className="card" style={{ gap: 16 }}>
      <div className="deck" ref={deck} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {books.map((x) => (
          <button key={x.id} className="top" onClick={() => nav.push({ name: 'book', id: x.id })} onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'start' })}>
            <Poster title={x.title} path={x.poster} author={x.directors?.join(', ') ?? ''} big w={112} />
            <span className="col grow" style={{ gap: 8, alignSelf: 'stretch' }}>
              <span className="serif t20 deck-t" lang={titleLang}>{x.title}</span>
              <span className="note two">{x.directors?.join(', ')}</span>
              <span className="grow" />
              <Progress b={x} />
              <PageLine b={x} time />
            </span>
          </button>
        ))}
      </div>
      {books.length > 1 && <span className="deck-n" aria-hidden="true">{books.map((x) => <i key={x.id} className={x === b ? 'on' : undefined} />)}</span>}
      <OpenBook key={b.id} id={b.id} />
      <div className="btns">
        <button className="btn btn-main" onClick={() => nav.page(b.id)}>{tr('Отметить')}</button>
        <button className="btn" onClick={() => nav.log(b.id)}>{tr('Дочитал')}</button>
        <button className="ib" aria-label={tr('Ещё: {0}', b.title)} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" /></button>
      </div>
      {more && (
        <Actions title={b.title} onClose={() => setMore(false)} items={[
          { text: tr('Сохранить цитату или мысль'), icon: 'comment', onClick: () => (setMore(false), onNote(b)) },
          { text: tr('Вернуть в «Хочу прочитать»'), icon: 'want', onClick: () => void move('want', tr('Вернули в «Хочу прочитать»')) },
          { text: tr('Отложить на время'), icon: 'clock', onClick: () => void move('paused', tr('Отложили')) },
        ]} />
      )}
    </div>
  );
}
