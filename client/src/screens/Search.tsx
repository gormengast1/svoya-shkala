import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sameBook } from '@domain/books.ts';
import { api, type BookHit, type SearchResult } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav, type Kind } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Sec, Seg } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { epName, useMark } from '../series/bits.tsx';
import { titleLang, tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { useAct } from '../people/bits.tsx';
import { SHELVES } from './Library.tsx';

type Into = 'want' | 'in_progress';
const KINDS = [tr('Фильмы'), tr('Сериалы'), tr('Книги')] as const;
const KIND_IDS: readonly Kind[] = ['film', 'series', 'book'];

// Поиск фильма или книги. В режиме записи («+») выбор сразу открывает лист.
// into — выбранная книга сразу встаёт на полку, и человек возвращается, откуда пришёл.
export function Search({ logMode, kind: first, into, q: said = '' }: { logMode: boolean; kind: Kind; into?: Into; q?: string }) {
  const nav = useNav();
  const [kind, setKind] = useParam<Kind>('kind', first, KIND_IDS);
  const [q, setQ] = useParam<string>('q', said);
  const input = useRef<HTMLInputElement>(null);
  useChrome({ back: nav.pop });
  useEffect(() => input.current?.focus(), []);

  const book = kind === 'book';
  const hint = book ? tr('Название, автор или ISBN') : kind === 'series' ? tr('Название сериала') : tr('Название фильма');
  const s = q.trim();
  return (
    <main className="screen">
      <h1>{into === 'want' ? tr('Что дальше?') : into ? tr('Что читаешь?') : logMode ? tr('Что записать?') : tr('Поиск')}</h1>
      {!into && <Seg label={tr('Что ищем')} value={KINDS[KIND_IDS.indexOf(kind)]!} options={KINDS} onChange={(k) => (setKind(KIND_IDS[KINDS.indexOf(k)]!), input.current?.focus())} />}
      <input
        ref={input}
        className="fld"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={hint}
        aria-label={hint}
        value={q}
        maxLength={200}
        onChange={(e) => setQ(e.target.value)}
      />
      {book ? <FindBook q={s} logMode={logMode} into={into} /> : kind === 'series' ? <FindSeries q={s} logMode={logMode} /> : <FindFilm q={s} logMode={logMode} />}
    </main>
  );
}

// Ждём, пока допишут. Ответ на прошлый запрос остаётся на экране, пока идёт новый.
export function useFound<T>(q: string, pause: number, ask: (q: string) => Promise<T>) {
  const [st, setSt] = useState<{ data: T | null; error: unknown; busy: boolean }>({ data: null, error: null, busy: false });
  const [n, setN] = useState(0);
  const fn = useRef(ask);
  fn.current = ask;
  useEffect(() => {
    if (q.length < 2) return setSt({ data: null, error: null, busy: false });
    let alive = true;
    setSt((s) => ({ ...s, error: null, busy: true }));
    const t = setTimeout(() => {
      fn.current(q).then(
        (data) => alive && setSt({ data, error: null, busy: false }),
        (error) => alive && setSt({ data: null, error, busy: false }),
      );
    }, pause);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, pause, n]);
  return { ...st, retry: () => setN((x) => x + 1) };
}

interface RowData {
  title: string;
  year: number | null;
  poster: string | null;
  directors?: string[] | null;
}
export function Row({ w, book, plus = false, note, off, onClick }: { w: RowData; book?: boolean; plus?: boolean; note?: string; off?: boolean; onClick: () => void }) {
  const by = w.directors?.join(', ') ?? '';
  return (
    <button disabled={off} onClick={onClick}>
      <Poster title={w.title} path={w.poster} author={book ? by : undefined} w={40} />
      <span className="grow">
        <b className="t16" lang={titleLang} style={{ display: 'block' }}>{w.title}</b>
        <span className="note">{[by, w.year].filter(Boolean).join(', ')}{note && ` · ${note}`}</span>
      </span>
      <Icon name={plus ? 'plus' : 'chevron'} size={16} />
    </button>
  );
}

// Открыть находку из чужой базы: сначала заводим её у себя
export function useAdding() {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  async function add(fn: () => Promise<{ id: string }>, then: (id: string) => void) {
    setAdding(true);
    try {
      then((await fn()).id);
    } catch (e) {
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось открыть') });
    } finally {
      setAdding(false);
    }
  }
  return { adding, add };
}

function FindFilm({ q, logMode }: { q: string; logMode: boolean }) {
  const nav = useNav();
  const { adding, add } = useAdding();
  const f = useFound<SearchResult>(q, 300, (s) => api.search(s, 'film'));
  const start = useLoad(async () => {
    const [popular, want] = await Promise.all([api.popular().catch(() => ({ items: [] })), api.want()]);
    return { popular: popular.items.slice(0, 12), want: want.items.slice(0, 12) };
  }, [], 'search');
  const open = (id: string) => (logMode ? nav.log(id) : nav.push({ name: 'film', id }));
  const external = (w: SearchResult['external'][number]) => <Row key={w.tmdbId} w={w} plus={logMode} off={adding} onClick={() => void add(() => api.addTmdb(w.tmdbId), open)} />;
  const mine = (w: RowData & { id: string }) => <Row key={w.id} w={w} plus={logMode} onClick={() => open(w.id)} />;

  if (q.length < 2) {
    const popular = !logMode && !!start.data?.popular.length;
    if (!start.data || (!popular && !start.data.want.length)) return null;
    return (
      <>
        <Sec title={popular ? tr('Популярно на неделе') : tr('Из «Хочу посмотреть»')} />
        <div className="list" aria-busy={adding}>{popular ? start.data.popular.map(external) : start.data.want.map(mine)}</div>
      </>
    );
  }
  return (
    <Found f={f} empty={!!f.data && !f.data.local.length && !f.data.external.length} hint={tr('Проверь название или напиши его в оригинале')}>
      <div className="list" aria-busy={adding}>
        {f.data?.local.map(mine)}
        {f.data?.external.map(external)}
      </div>
    </Found>
  );
}

// Сериал записывают сериями, поэтому выбор открывает карточку. Начатый отмечаем прямо отсюда
function FindSeries({ q, logMode }: { q: string; logMode: boolean }) {
  const nav = useNav();
  const { adding, add } = useAdding();
  const { mark, busy } = useMark();
  const f = useFound<SearchResult>(q, 300, (s) => api.search(s, 'series'));
  const start = useLoad(async () => {
    const [popular, mine] = await Promise.all([api.series.popular().catch(() => ({ items: [] })), api.series.mine()]);
    return { popular: popular.items.slice(0, 12), now: mine.items.filter((w) => w.status === 'in_progress' && w.next).slice(0, 12) };
  }, [], 'find.series');
  const open = (id: string) => nav.push({ name: 'film', id });
  const external = (w: SearchResult['external'][number]) => <Row key={w.tmdbId} w={w} plus={false} off={adding} onClick={() => void add(() => api.addTmdb(w.tmdbId, 'series'), open)} />;
  if (q.length < 2) {
    if (!start.data) return null;
    const { popular, now } = start.data;
    return (
      <>
        {logMode && now.length > 0 && (
          <>
            <Sec title={tr('Отметить серию')} />
            <div className="list" aria-busy={busy}>
              {now.map((w) => <Row key={w.id} w={{ ...w, directors: [epName(w.next!)], year: null }} plus off={busy} onClick={() => void mark(w.id, w.title, w.next!).then((ok) => ok && nav.pop())} />)}
            </div>
          </>
        )}
        {popular.length > 0 && (
          <>
            <Sec title={tr('Популярно на неделе')} />
            <div className="list" aria-busy={adding}>{popular.map(external)}</div>
          </>
        )}
      </>
    );
  }
  return (
    <Found f={f} empty={!!f.data && !f.data.local.length && !f.data.external.length} hint={tr('Проверь название или напиши его в оригинале')}>
      <div className="list" aria-busy={adding}>
        {f.data?.local.map((w) => <Row key={w.id} w={w} plus={false} onClick={() => open(w.id)} />)}
        {f.data?.external.map(external)}
      </div>
    </Found>
  );
}

function FindBook({ q, logMode, into }: { q: string; logMode: boolean; into?: Into }) {
  const nav = useNav();
  const { adding, add } = useAdding();
  const { busy, act } = useAct();
  // пауза длиннее, чем у фильмов: у Google Books дневной предел запросов
  const f = useFound(q, 600, async (s) => {
    const [local, far] = await Promise.all([api.search(s, 'book'), api.bookSearch(s)]);
    const known = local.local;
    const isNew = (b: BookHit) => !known.some((w) => sameBook({ title: w.title, authors: w.directors ?? [] }, b));
    return { local: known, far: far.items.filter(isNew), partial: far.partial };
  });
  const shelf = useLoad(() => api.books(), [], 'books');
  const mine = (id: string) => shelf.data?.items.find((b) => b.id === id);
  const plus = logMode || !!into;
  const noteOf = (id: string) => (into && mine(id) ? SHELVES.find(([s]) => s === mine(id)!.status)![1] : undefined);
  function open(id: string) {
    if (!into) return logMode ? nav.log(id) : nav.push({ name: 'book', id });
    const was = mine(id);
    // уже там или прочитана: молча полку не меняем, открываем карточку
    if (was && (was.status === into || (was.status === 'done' && into === 'want'))) return nav.push({ name: 'book', id });
    const back = () => (was ? api.setBook(id, { status: was.status, page: was.page }) : api.removeBook(id));
    void act(() => api.setBook(id, { status: into, ...(was?.status === 'done' && { page: 0 }) }), into === 'want' ? tr('Добавили в «Хочу прочитать»') : tr('Теперь ты читаешь эту книгу'), back).then((ok) => ok && nav.pop());
  }
  const own = <button className="btn" onClick={() => nav.push({ name: 'own', title: q })}>{tr('Добавить свою книгу')}</button>;

  if (q.length < 2) {
    const now = shelf.data?.items.filter((b) => b.status === 'in_progress') ?? [];
    const want = into === 'want' ? [] : (shelf.data?.items.filter((b) => b.status === 'want').slice(0, 12) ?? []);
    return (
      <>
        {into && !want.length && <p className="note">{into === 'want' ? tr('Выбери книгу, и она встанет на полку «Дальше»') : tr('Выбери книгу и отмечай, сколько прочитал')}</p>}
        {now.length > 0 && !into && (
          <>
            <Sec title={logMode ? tr('Отметить страницу') : tr('Читаю сейчас')} />
            <div className="list">{now.map((b) => <Row key={b.id} w={b} book plus={logMode} onClick={() => (logMode ? nav.page(b.id) : open(b.id))} />)}</div>
          </>
        )}
        {want.length > 0 && (
          <>
            <Sec title={tr('Из «Хочу прочитать»')} />
            <div className="list">{want.map((b) => <Row key={b.id} w={b} book plus={plus} off={busy} onClick={() => open(b.id)} />)}</div>
          </>
        )}
      </>
    );
  }
  return (
    <Found f={f} empty={!!f.data && !f.data.local.length && !f.data.far.length} hint={tr('Проверь название или добавь книгу сам')} action={own}>
      <div className="list" aria-busy={adding}>
        {f.data?.local.map((w) => <Row key={w.id} w={w} book plus={plus} note={noteOf(w.id)} off={busy} onClick={() => open(w.id)} />)}
        {f.data?.far.map((b) => (
          <Row key={JSON.stringify(b.refs)} w={{ ...b, directors: b.authors }} book plus={plus} off={adding || busy} onClick={() => void add(() => api.addBook(b.refs), open)} />
        ))}
      </div>
      {f.data?.partial && <p className="note">{tr('Одна из баз книг сейчас не отвечает, поэтому нашлось не всё')}</p>}
      <p className="note center">{tr('Нет нужной книги?')}</p>
      {own}
    </Found>
  );
}

function Found({ f, empty, hint, action, children }: {
  f: { data: unknown; error: unknown; busy: boolean; retry: () => void };
  empty: boolean;
  hint: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  if (f.error) return <ErrorBox error={f.error} retry={f.retry} />;
  if (!f.data) return <Skeleton rows={6} />;
  if (empty) {
    return (
      <Empty title={tr('Ничего не нашлось')}>
        <p className="note">{hint}</p>
        {action}
      </Empty>
    );
  }
  return children;
}
