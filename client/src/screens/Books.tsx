import { api, type MyBook } from '../api/index.ts';
import { books, num } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { SearchHead, Sec } from '../ui/Bits.tsx';
import { BookTile, PageLine, Progress } from '../ui/BookBits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';

export const useShelf = () => useLoad(() => api.books(), [], 'books');

// Вкладка «Книги»: что читаешь сейчас, что дальше и что прочитал.
export function Books() {
  const nav = useNav();
  const d = useShelf();
  if (!d.data) {
    return (
      <main className="screen">
        <h1>{tr('Книги')}</h1>
        {d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}
      </main>
    );
  }
  const all = d.data.items;
  const on = (s: MyBook['status']) => all.filter((b) => b.status === s);
  const [now, ...more] = on('in_progress');
  const want = on('want');
  const done = on('done');

  return (
    <main className="screen">
      <SearchHead title={now ? tr('Читаю сейчас') : tr('Книги')} kind="book" />
      {now && (
        <div className="card" style={{ gap: 16 }}>
          <button className="top" onClick={() => nav.push({ name: 'book', id: now.id })}>
            <Poster title={now.title} path={now.poster} author={now.directors?.join(', ') ?? ''} big w={96} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="serif t20">{now.title}</span>
              <span className="note">{now.directors?.join(', ')}</span>
              <Progress b={now} />
              <PageLine b={now} time />
            </span>
          </button>
          <div className="btns">
            <button className="btn btn-main" onClick={() => nav.page(now.id)}>{tr('Отметить')}</button>
            <button className="btn" onClick={() => nav.log(now.id)}>{tr('Дочитал')}</button>
          </div>
        </div>
      )}
      {!now && (
        <div className="card">
          <h2>{all.length ? tr('Сейчас книги нет') : tr('Что читаешь?')}</h2>
          <p className="note">{want.length ? tr('Возьми одну из списка ниже и нажми «Начать читать»') : tr('Найди книгу и отмечай страницы: видно, сколько осталось и когда дочитаешь')}</p>
          <div className="btns"><button className="btn btn-main" onClick={() => nav.push({ name: 'search', kind: 'book' })}>{tr('Найти книгу')}</button></div>
        </div>
      )}
      {more.length > 0 && (
        <>
          <Sec title={tr('Ещё читаю')} />
          <div className="list">
            {more.map((b) => (
              <button key={b.id} onClick={() => nav.push({ name: 'book', id: b.id })}>
                <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={40} />
                <span className="col grow">
                  <b className="t16">{b.title}</b>
                  <Progress b={b} />
                  <PageLine b={b} />
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        </>
      )}
      {want.length > 0 && (
        <>
          <Sec title={tr('Дальше')} link={tr('Все {0}', num(want.length))} onClick={() => nav.push({ name: 'library', shelf: 'want' })} />
          <div className="rail">{want.slice(0, 14).map((b) => <BookTile key={b.id} b={b} />)}</div>
        </>
      )}
      {done.length > 0 && (
        <>
          <Sec title={tr('Прочитал')} link={tr('Все {0}', num(done.length))} onClick={() => nav.push({ name: 'library', shelf: 'done' })} />
          <div className="rail">{done.slice(0, 14).map((b) => <BookTile key={b.id} b={b}><Marks rating={b.rating} liked={b.liked} size={12} /></BookTile>)}</div>
        </>
      )}
      {all.length > 0 && <button className="btn" onClick={() => nav.push({ name: 'library' })}>{tr('Вся библиотека, {0}', books(all.length))}</button>}
    </main>
  );
}
