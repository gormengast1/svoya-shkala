import { sameBook } from '@domain/books.ts';
import { api, type HotShown } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { titleLang, tr, trReady } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { SHELVES } from '../screens/Library.tsx';
import { useAdding } from '../screens/Search.tsx';
import { Head } from '../shelf/Head.tsx';
import { useLoad } from '../store.ts';
import { Out } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

// Книги из чужих рейтингов продаж: чей список и за какое время, пишем всегда
const useHot = () => useLoad(() => api.hotBooks(), [], 'hot');

// Нашли книгу в базах: открываем карточку. Не нашли: поиск с готовым названием
function useOpen() {
  const nav = useNav();
  const { adding, add } = useAdding();
  const open = (b: HotShown) =>
    b.refs ? void add(() => api.addBook(b.refs!), (id) => nav.push({ name: 'book', id })) : nav.push({ name: 'search', kind: 'book', q: b.title });
  return { adding, open };
}

// Ряд на вкладке «Книги»
export function HotRail() {
  const nav = useNav();
  const d = useHot();
  const { adding, open } = useOpen();
  const lists = d.data?.lists.slice(0, 2) ?? [];
  if (!lists.length) return null;
  return (
    <>
      <Head title={tr('Сейчас читают')} n={d.data!.lists.reduce((n, l) => n + l.books.length, 0)} onAll={() => nav.push({ name: 'hot' })} />
      <div className="rail" aria-busy={adding}>
        {lists.flatMap((l) => l.books.map((b) => (
          <button key={`${l.id}.${b.place}`} className="tile" disabled={adding} onClick={() => open(b)}>
            <Poster title={b.title} path={b.poster} author={b.author} big />
            <b lang={titleLang}>{b.title}</b>
            <span className="note">{l.name}</span>
          </button>
        )))}
      </div>
    </>
  );
}

export function Hot() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useHot();
  const shelf = useLoad(() => api.books(), [], 'books');
  const { adding, open } = useOpen();
  const mine = (b: HotShown) => shelf.data?.items.find((x) => sameBook({ title: x.title, authors: x.directors ?? [] }, { title: b.title, authors: [b.author] }));
  return (
    <main className="screen">
      <h1>{tr('Сейчас читают')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={8} />)}
      {d.data?.lists.map((l) => (
        <section key={l.id} className="col" style={{ gap: 12 }} aria-label={l.name}>
          <div className="col">
            <h2>{l.name}</h2>
            <p className="note">{trReady(l.basis)}{l.ad && <>. {tr('Данные самого магазина, публикация рекламная')}</>}</p>
          </div>
          <div className="list" aria-busy={adding}>
            {l.books.map((b) => {
              const on = mine(b);
              return (
                <button key={b.title} disabled={adding} onClick={() => (on ? nav.push({ name: 'book', id: on.id }) : open(b))}>
                  <span className="rank">{b.place}</span>
                  <Poster title={b.title} path={b.poster} author={b.author} w={40} />
                  <span className="grow">
                    <b className="t16" lang={titleLang} style={{ display: 'block' }}>{b.title}</b>
                    <span className="note" style={{ display: 'block' }}>{b.author}</span>
                    {on && <span className="note row" style={{ gap: 4 }}><Icon name="check" size={14} />{SHELVES.find(([s]) => s === on.status)![1]}</span>}
                  </span>
                  <Icon name={on || b.refs ? 'chevron' : 'search'} size={16} />
                </button>
              );
            })}
          </div>
          <p className="note"><Out own href={l.url}>{tr('Источник: {0}', new URL(l.url).host.replace('www.', ''))}</Out></p>
        </section>
      ))}
    </main>
  );
}
