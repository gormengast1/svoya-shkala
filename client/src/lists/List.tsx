import { useEffect, useState } from 'react';
import { api, type ListItem, type ListPage, type SearchResult } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { titleLang, tr } from '../i18n.ts';
import { cardOf, useNav } from '../nav.tsx';
import { Face, Moderate, useAct } from '../people/bits.tsx';
import { useLoad } from '../store.ts';
import { shareLink } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { authorOf, Poster } from '../ui/Poster.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import { Empty, ErrorBox, GridSkeleton, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { undoWith } from '../ui/undo.ts';
import { ListForm, ListRow } from './bits.tsx';

// Все мои списки или списки другого человека
export function Lists({ handle, who }: { handle?: string; who?: string }) {
  const nav = useNav();
  const [fresh, setFresh] = useState(false);
  const d = useLoad(() => (handle ? api.people.lists(handle) : api.lists.mine()), [handle]);
  const items = d.data?.items.filter((l) => handle || !l.shelf); // свои полки стоят в «Книгах»
  useChrome({ back: nav.pop, main: handle ? null : { text: tr('Новый список'), onClick: () => setFresh(true) } });
  return (
    <>
    <main className="screen">
      <div className="col"><h1>{tr('Списки')}</h1>{who && <p className="note">{who}</p>}</div>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {items?.length === 0 && <Empty title={tr('Списков пока нет')}><p className="note">{handle ? tr('Здесь будут открытые списки этого человека') : tr('Собери фильмы по любому поводу: к Новому году, любимый режиссёр, что показать другу')}</p>{!handle && <button className="btn" onClick={() => setFresh(true)}>{tr('Создать список')}</button>}</Empty>}
      {!!items?.length && <div className="list">{items.map((l) => <ListRow key={l.id} l={l} />)}</div>}
    </main>
    {fresh && <ListForm onClose={() => setFresh(false)} onDone={(id) => nav.push({ name: 'list', id })} />}
    </>
  );
}

export function List({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const { act } = useAct();
  const d = useLoad(() => api.lists.get(id), [id]);
  const [open, setOpen] = useState<'menu' | 'form' | 'order' | 'report' | null>(null);
  const l = d.data;
  useChrome({ back: nav.pop, main: l?.mine ? { text: l.shelf ? tr('Добавить книги') : tr('Добавить фильм'), onClick: () => nav.push({ name: l.shelf ? 'shelfAdd' : 'listAdd', id, title: l.title }) } : null });
  if (!l) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />}</main>;
  if (open === 'order') return <Order l={l} onDone={() => setOpen(null)} />;
  const seen = l.items.filter((x) => x.seen).length;

  const remove = () => void act(async () => {
    await api.lists.remove(id);
    nav.pop(); // до перечитывания: удалённого списка уже нет
  }).then((ok) => {
    if (!ok) return;
    toast({ text: l?.shelf ? tr('Полка удалена, книги на месте') : tr('Список удалён'), action: undoWith(toast, () => api.lists.restore(id)) });
  });
  const share = () => void act(async () => shareLink((await api.lists.link(id)).link, l.title));

  return (
    <>
      <main className="screen">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <h1 className="grow">{l.title}</h1>
          <button className="ib" style={{ margin: '-4px -12px 0 0' }} aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setOpen('menu')}><Icon name="more" /></button>
        </div>
        {l.mine ? (l.hidden && <p className="note row" style={{ gap: 4 }}><Icon name="lock" size={14} />{tr('Только я')}</p>) : (
          <button className="row" style={{ minHeight: 44 }} onClick={() => nav.push({ name: 'person', handle: l.who.handle })}><Face who={l.who} size={32} /><b>{l.who.name}</b></button>
        )}
        {l.removed && <p className="note">{tr('Список скрыт из-за жалоб, видишь его только ты')}</p>}
        {l.note && <ReviewText body={l.note} spoiler={false} />}
        {l.items.length > 0 && !(l.shelf && l.mine) && (
          <div className="col" style={{ gap: 8 }}>
            <p className="m">{tr('Знакомо {0} из {1}', seen, l.items.length)}</p>
            <span className="progress"><i style={{ width: `${(seen / l.items.length) * 100}%` }} /></span>
          </div>
        )}
        {l.items.length === 0 && <Empty title={l.shelf ? tr('На полке пока пусто') : tr('Список пока пуст')}>{l.mine && !l.shelf && <p className="note">{tr('Добавь фильм поиском или кнопкой «В список» на карточке')}</p>}</Empty>}
        <Films l={l} />
      </main>
      {open === 'menu' && (
        <Actions title={l.title} onClose={() => setOpen(null)} items={l.mine ? [
          { text: tr('Поделиться'), icon: 'upload', onClick: () => (setOpen(null), share()) },
          { text: l.shelf ? tr('Изменить полку') : tr('Изменить список'), icon: 'pencil', onClick: () => setOpen('form') },
          ...(l.items.length ? [{ text: tr('Порядок и лишнее'), icon: 'list' as const, onClick: () => setOpen('order') }] : []),
          { text: l.shelf ? tr('Удалить полку') : tr('Удалить список'), icon: 'trash', onClick: () => (setOpen(null), remove()) },
        ] : [
          { text: tr('Поделиться'), icon: 'upload', onClick: () => (setOpen(null), share()) },
          { text: tr('Пожаловаться'), icon: 'more', onClick: () => setOpen('report') },
        ]} />
      )}
      {open === 'form' && <ListForm shelf={l.shelf} id={id} old={{ title: l.title, note: l.note ?? '', ranked: l.ranked, hidden: l.hidden }} onClose={() => setOpen(null)} />}
      {open === 'report' && <Moderate what={{ type: 'list', id }} who={l.who} onClose={() => setOpen(null)} onBlocked={nav.pop} />}
    </>
  );
}

function Films({ l }: { l: ListPage }) {
  const nav = useNav();
  // к фильмам есть пояснения: тогда строками, в сетке их негде читать
  if (l.items.some((w) => w.note)) {
    return (
      <div className="list">
        {l.items.map((w, i) => (
          <button key={w.id} style={{ alignItems: 'flex-start' }} onClick={() => nav.push(cardOf(w, w.id))}>
            <Poster title={w.title} path={w.poster} author={authorOf(w)} w={56} />
            <span className="col grow">
              <b className="t16" lang={titleLang}>{l.ranked && `${i + 1}. `}{w.title}</b>
              {w.rating != null ? <Marks rating={w.rating} size={12} /> : <span className="note row" style={{ gap: 4 }}>{w.seen && <Icon name="watched" size={14} />}{w.year}</span>}
              {w.note && <span style={{ whiteSpace: 'pre-line' }}>{w.note}</span>}
            </span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="grid">
      {l.items.map((w, i) => (
        <button key={w.id} className="tile" onClick={() => nav.push(cardOf(w, w.id))}>
          <Poster title={w.title} path={w.poster} author={authorOf(w)} big />
          <b lang={titleLang}>{l.ranked && `${i + 1}. `}{w.title}</b>
          {w.rating != null ? <Marks rating={w.rating} size={12} /> : <span className="note row" style={{ gap: 4 }}>{w.seen && <Icon name="watched" size={14} />}{w.year}</span>}
        </button>
      ))}
    </div>
  );
}

// Порядок: впиши место или подними на одно. Сохраняем разом, когда закончил
function Order({ l, onDone }: { l: ListPage; onDone: () => void }) {
  const toast = useToast();
  const { busy, act } = useAct();
  const [items, setItems] = useState<ListItem[]>(l.items);
  const removed = l.items.filter((x) => !items.includes(x)).map((x) => x.id);
  const changed = items.some((x, i) => x !== l.items[i]) || removed.length > 0;
  const save = () => (changed ? void act(() => api.lists.order(l.id, items.map((x) => x.id), removed), tr('Сохранено')).then((ok) => ok && onDone()) : onDone());
  useChrome({ back: save, main: { text: tr('Сохранить порядок'), progress: busy, onClick: save } });
  const drop = (w: ListItem, at: number) => {
    setItems((a) => a.filter((x) => x !== w));
    toast({ text: tr('Убрали: {0}', w.title), action: { text: tr('Вернуть'), onClick: () => setItems((a) => (a.includes(w) ? a : [...a.slice(0, at), w, ...a.slice(at)])) } });
  };
  const move = (from: number, to: number) => setItems((a) => {
    const b = a.filter((_, i) => i !== from);
    b.splice(Math.max(0, Math.min(to, b.length)), 0, a[from]!);
    return b;
  });
  return (
    <main className="screen">
      <div className="col"><h1>{tr('Порядок')}</h1><p className="note">{tr('Впиши место или подними стрелкой')}</p></div>
      <div className="list">
        {items.map((w, i) => (
          <div key={w.id} className="ord">
            <Place at={i} name={w.title} onMove={(to) => move(i, to)} />
            <b className="grow two" lang={titleLang}>{w.title}</b>
            <button className="ib" disabled={i === 0} aria-label={tr('Поднять: {0}', w.title)} onClick={() => move(i, i - 1)}><Icon name="up" /></button>
            <button className="ib" aria-label={tr('Убрать из списка: {0}', w.title)} onClick={() => drop(w, i)}><Icon name="close" /></button>
          </div>
        ))}
      </div>
    </main>
  );
}

function Place({ at, name, onMove }: { at: number; name: string; onMove: (to: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    const n = Number(text);
    if (text && n >= 1 && n - 1 !== at) onMove(n - 1);
    setText(null);
  };
  return <input className="place" inputMode="numeric" enterKeyHint="done" aria-label={tr('Место: {0}', name)} value={text ?? String(at + 1)} maxLength={3} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}

// На полку ставим из своей библиотеки: отмечаем сразу несколько
export function ShelfAdd({ id, title }: { id: string; title: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop, main: { text: tr('Готово'), onClick: nav.pop } });
  const inside = useLoad(() => api.lists.get(id), [id]);
  const d = useLoad(() => api.books(), [], 'books');
  const { busy, act } = useAct();
  const [q, setQ] = useState('');
  const s = q.trim().toLowerCase();
  const has = new Set(inside.data?.items.map((x) => x.id));
  const all = d.data?.items ?? [];
  const found = all.filter((b) => !s || `${b.title} ${b.directors?.join(' ') ?? ''}`.toLowerCase().includes(s));
  const failed = d.error ?? inside.error;
  return (
    <main className="screen">
      <div className="col"><h1>{tr('Добавить книги')}</h1><p className="note">{title}</p></div>
      {all.length > 8 && <input className="fld" type="search" autoComplete="off" placeholder={tr('Название или автор')} aria-label={tr('Название или автор')} value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} />}
      {(!d.data || !inside.data) && (failed ? <ErrorBox error={failed} retry={() => (d.reload(), inside.reload())} /> : <Skeleton rows={6} />)}
      {d.data && !found.length && <Empty title={all.length ? tr('Ничего не нашли') : tr('В библиотеке пока нет книг')} />}
      {d.data && inside.data && found.length > 0 && (
        <div className="list" aria-busy={busy}>
          {found.slice(0, 100).map((b) => (
            <button key={b.id} role="checkbox" aria-checked={has.has(b.id)} disabled={busy} onClick={() => void act(() => api.lists.put(id, b.id, !has.has(b.id)))}>
              <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={40} />
              <span className="grow"><b className="t16" lang={titleLang} style={{ display: 'block' }}>{b.title}</b><span className="note">{b.directors?.join(', ')}</span></span>
              <Icon name={has.has(b.id) ? 'check' : 'plus'} size={20} />
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

// Поиск, который не закрывается: добавляем фильмы один за другим
export function ListAdd({ id, title }: { id: string; title: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop, main: { text: tr('Готово'), onClick: nav.pop } });
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const inside = useLoad(() => api.lists.get(id), [id]);
  const found = useLoad<SearchResult | null>(() => (q.length < 2 ? Promise.resolve(null) : api.search(q, 'film')), [q]);
  const { busy, act } = useAct();
  const [added, setAdded] = useState<Record<number, string>>({}); // заведённые сейчас фильмы TMDB: их номера у нас
  const has = new Set(inside.data?.items.map((x) => x.id));
  const hint = tr('Название фильма');
  const row = (key: string | number, w: { title: string; year: number | null; poster: string | null }, on: boolean, toggle: () => Promise<void>) => (
    <button key={key} role="checkbox" aria-checked={on} disabled={busy || !inside.data} onClick={() => void act(toggle)}>
      <Poster title={w.title} path={w.poster} w={40} />
      <span className="grow"><b className="t16" lang={titleLang} style={{ display: 'block' }}>{w.title}</b><span className="note">{w.year}</span></span>
      <Icon name={on ? 'check' : 'plus'} size={20} />
    </button>
  );
  const r = found.data;
  return (
    <main className="screen">
      <div className="col"><h1>{tr('Добавить фильм')}</h1><p className="note">{title}</p></div>
      <input className="fld" type="search" autoFocus enterKeyHint="search" autoComplete="off" placeholder={hint} aria-label={hint} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
      {found.error != null && !r && <ErrorBox error={found.error} retry={found.reload} />}
      {r && r.local.length + r.external.length === 0 && <Empty title={tr('Ничего не нашли')} />}
      {r && r.local.length + r.external.length > 0 && (
        <div className="list" aria-busy={busy}>
          {r.local.map((w) => row(w.id, w, has.has(w.id), () => api.lists.put(id, w.id, !has.has(w.id))))}
          {r.external.map((w) => {
            const ours = added[w.tmdbId];
            const on = !!ours && has.has(ours);
            return row(w.tmdbId, w, on, async () => {
              const workId = ours ?? (await api.addTmdb(w.tmdbId)).id;
              setAdded((a) => ({ ...a, [w.tmdbId]: workId }));
              await api.lists.put(id, workId, !on);
            });
          })}
        </div>
      )}
    </main>
  );
}
