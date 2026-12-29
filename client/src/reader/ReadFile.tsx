import { useContext, useEffect, useState } from 'react';
import { sameBook, wordsOf } from '@domain/books.ts';
import { api, type BookRefs, type MyBook } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import { MeCtx, useNav } from '../nav.tsx';
import { Actions } from '../ui/Actions.tsx';
import { Head } from '../shelf/Head.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { FileInput, PickFile } from './OpenBook.tsx';
import { TROUBLE, type Trouble } from './types.ts';

interface About { title: string; authors: string[] }
interface Match { key: string; title: string; poster: string | null; authors: string[]; year: number | null; id?: string; refs?: BookRefs }

// Вход в читалку на вкладке «Книги»: выбрал файл, а книгу находим по названию внутри него
export function ReadFile({ all }: { all: MyBook[] }) {
  const me = useContext(MeCtx);
  const [file, setFile] = useState<File | null>(null);
  if (!me?.reader) return null;
  return (
    <>
      <Head title={tr('Читалка')} />
      <div className="list">
        <label>
          <Icon name="book" />
          <span className="grow">
            <span className="t16" style={{ display: 'block' }}>{tr('Открыть файл книги')}</span>
            <span className="note">{tr('EPUB или FB2. Книга останется на этом устройстве')}</span>
          </span>
          <Icon name="chevron" size={16} />
          <FileInput label={tr('Открыть файл книги')} onPick={setFile} />
        </label>
      </div>
      {file && <WhichBook file={file} all={all} onPick={setFile} onClose={() => setFile(null)} />}
    </>
  );
}

const exact = (a: About, b: About) => sameBook(a, b) && wordsOf(a.title).join(' ') === wordsOf(b.title).join(' ');

function WhichBook({ file, all, onPick, onClose }: { file: File; all: MyBook[]; onPick: (f: File) => void; onClose: () => void }) {
  const nav = useNav();
  const [about, setAbout] = useState<About | null>(null);
  const [found, setFound] = useState<Match[] | null>(null);
  const [fail, setFail] = useState<Trouble | 'offline' | null>(null);
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false);

  useEffect(() => {
    let alive = true;
    setAbout(null);
    setFound(null);
    setFail(null);
    setMiss(false);
    async function look() {
      let engine: typeof import('./engine.ts');
      try {
        engine = await import('./engine.ts');
      } catch {
        return alive && setFail('offline');
      }
      let a: About;
      try {
        a = await engine.aboutBook(file);
      } catch (e) {
        return alive && setFail((e as { code?: Trouble }).code ?? 'unreadable');
      }
      if (!alive) return;
      // эта самая книга уже на полке: спрашивать нечего
      const mine = all.filter((b) => sameBook({ title: b.title, authors: b.directors ?? [] }, a));
      const sure = mine.filter((b) => exact({ title: b.title, authors: b.directors ?? [] }, a));
      if (sure.length === 1) return go(sure[0]!.id);
      setAbout(a);
      const list: Match[] = mine.map((b) => ({ key: b.id, id: b.id, title: b.title, poster: b.poster, authors: b.directors ?? [], year: b.year }));
      if (a.title.length > 1) {
        const [near, far] = await Promise.all([
          api.search(a.title.slice(0, 200), 'book').then((r) => r.local, () => []),
          api.bookSearch(a.title.slice(0, 200)).then((r) => r.items, () => []),
        ]);
        for (const w of near) if (!list.some((m) => m.id === w.id)) list.push({ key: w.id, id: w.id, title: w.title, poster: w.poster, authors: w.directors ?? [], year: w.year });
        for (const b of far) if (!list.some((m) => sameBook(m, b))) list.push({ key: JSON.stringify(b.refs), refs: b.refs, title: b.title, poster: b.poster, authors: b.authors, year: b.year });
      }
      const close = (m: Match) => (exact(m, a) ? 0 : sameBook(m, a) ? 1 : 2);
      if (alive) setFound(list.sort((x, y) => close(x) - close(y)).slice(0, 5));
    }
    void look();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  function go(id: string) {
    onClose();
    nav.push({ name: 'reader', id, file });
  }
  async function add(fn: () => Promise<{ id: string }>) {
    setBusy(true);
    setMiss(false);
    try {
      go((await fn()).id);
    } catch {
      setMiss(true);
      setBusy(false);
    }
  }
  const own = () => void add(() => api.addOwnBook({ title: about!.title.slice(0, 200), author: about!.authors.join(', ').slice(0, 200), pages: null }));

  if (fail) {
    return (
      <Actions title={tr('Файл не открылся')} items={[]} onClose={onClose}>
        <p role="alert">{fail === 'offline' ? tr('Нет связи. Проверь интернет и попробуй ещё раз') : TROUBLE[fail]}</p>
        <PickFile text={tr('Выбрать другой')} onPick={onPick} />
      </Actions>
    );
  }
  return (
    <Actions title={tr('Какая это книга?')} items={about && found && !busy ? [{ text: tr('Добавить как свою книгу'), icon: 'plus', onClick: own }] : []} onClose={onClose}>
      {about && <p className="note" lang={titleLang}>{tr('В файле: {0}', [about.title, about.authors.join(', ')].filter(Boolean).join(', '))}</p>}
      {!found && <p role="status">{about ? tr('Ищем эту книгу…') : tr('Открываем книгу…')}</p>}
      {found && !found.length && <p>{tr('В базах такой нет. Добавь её как свою, увидишь её только ты')}</p>}
      {!!found?.length && (
        <div className="list" aria-busy={busy}>
          {found.map((m) => (
            <button key={m.key} disabled={busy} onClick={() => (m.id ? go(m.id) : void add(() => api.addBook(m.refs!)))}>
              <Poster title={m.title} path={m.poster} author={m.authors.join(', ')} w={40} />
              <span className="grow">
                <b className="t16" lang={titleLang} style={{ display: 'block' }}>{m.title}</b>
                <span className="note">{[m.authors.join(', '), m.year].filter(Boolean).join(', ')}</span>
              </span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </div>
      )}
      {miss && <p role="alert">{tr('Не получилось добавить')}</p>}
    </Actions>
  );
}
