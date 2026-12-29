import { useState } from 'react';
import { LIST_NOTE, LIST_TITLE } from '@domain/lists.ts';
import { api, type ListForm as Form, type ListLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { books } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { useLoad } from '../store.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chip, LinkRow } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Restored } from '../ui/Restored.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

const size = (n: number) => (n ? tr('В списке: {0}', n) : tr('Пока пусто'));
const sizeOf = (l: ListLite) => (l.shelf && l.count ? books(l.count) : size(l.count));

// Строка списка: первые постеры стопкой, название, сколько внутри
export function ListRow({ l, author = false }: { l: ListLite; author?: boolean }) {
  const nav = useNav();
  return (
    <button className="lrow" onClick={() => nav.push({ name: 'list', id: l.id })}>
      <span className="fan" aria-hidden="true">{l.posters.length ? l.posters.slice(0, 3).map((p, i) => <Poster key={i} title="" path={p} w={32} />) : <Icon name="list" />}</span>
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{l.title}</b>
        <span className="note row" style={{ gap: 4 }}>{l.hidden && <Icon name="lock" size={14} />}{author ? `${l.name} · ${sizeOf(l)}` : sizeOf(l)}</span>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}

// Новый список или правка
// Полка — тот же список, только для книг: стоит в «Книгах» и сначала видна одному хозяину
export function ListForm({ old, id, workId, shelf = false, onClose, onDone }: { old?: Form; id?: string; workId?: string; shelf?: boolean; onClose: () => void; onDone?: (id: string) => void }) {
  const { busy, act } = useAct();
  const d = useDraft(`list.${id ?? (shelf ? 'shelf' : 'new')}`, JSON.stringify(old ?? { title: '', note: '', ranked: false, hidden: shelf }));
  const f = JSON.parse(d.text) as Form;
  const form = useMiss();
  const set = (p: Partial<Form>) => (form.ok(), d.set(JSON.stringify({ ...f, ...p })));
  async function save() {
    if (!form.need('title', !!f.title.trim(), shelf ? tr('Напиши, как назвать полку') : tr('Напиши, как назвать список'))) return;
    const b = { ...f, title: f.title.trim(), note: f.note.trim() };
    let made = id ?? '';
    const ok = await act(async () => {
      if (id) await api.lists.edit(id, b);
      else made = (await api.lists.create({ ...b, shelf }, workId)).id;
    }, id ? tr('Сохранено') : shelf ? tr('Полка создана') : tr('Список создан'));
    if (ok) (d.done(), onClose(), onDone?.(made));
  }
  const head = shelf ? (id ? tr('Изменить полку') : tr('Новая полка')) : id ? tr('Изменить список') : tr('Новый список');
  const name = shelf ? tr('Название полки') : tr('Название списка');
  useChrome({ back: onClose, main: { text: id ? (shelf ? tr('Сохранить полку') : tr('Сохранить список')) : shelf ? tr('Создать полку') : tr('Создать список'), progress: busy, onClick: () => void save() } });
  return (
    <Sheet label={head} onClose={onClose}>
        <SheetHead title={head} onClose={onClose} />
        <Restored on={!!old && d.restored} onReset={d.reset} />
        <input className="fld" autoFocus placeholder={name} aria-label={name} value={f.title} maxLength={LIST_TITLE} onChange={(e) => set({ title: e.target.value })} {...form.bind('title')} />
        <Miss of={form} at="title" />
        <textarea className="fld" rows={3} placeholder={shelf ? tr('Что на ней стоит, если хочешь') : tr('О чём он, если хочешь')} aria-label={tr('Описание')} value={f.note} maxLength={LIST_NOTE} onChange={(e) => set({ note: e.target.value })} />
        <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
          <Chip on={f.ranked} onClick={() => set({ ranked: !f.ranked })}>{tr('По местам')}</Chip>
          <Chip on={f.hidden} onClick={() => set({ hidden: !f.hidden })}><Icon name="lock" size={16} />{tr('Только я')}</Chip>
        </div>
    </Sheet>
  );
}

// С карточки фильма — в какие списки положить, с карточки книги — на какие полки.
// Список, куда книга уже попала, показываем и ей: иначе её оттуда не убрать
export function AddToList({ workId, title, book = false, onClose }: { workId: string; title: string; book?: boolean; onClose: () => void }) {
  const d = useLoad(() => api.lists.mine(workId), [workId]);
  const { busy, act } = useAct();
  const [fresh, setFresh] = useState(false);
  const items = d.data?.items.filter((l) => l.shelf === book || l.has);
  if (fresh || items?.length === 0) return <ListForm shelf={book} workId={workId} onClose={onClose} />;
  return (
    <Actions title={book ? tr('На полку') : tr('В список')} onClose={onClose} items={d.data ? [{ text: book ? tr('Новая полка') : tr('Новый список'), icon: 'plus', onClick: () => setFresh(true) }] : []}>
      <p className="note">{title}</p>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {items && (
        <div className="list">
          {items.map((l) => (
            <button key={l.id} role="checkbox" aria-checked={l.has} disabled={busy} onClick={() => void act(() => api.lists.put(l.id, workId, !l.has))}>
              <Icon name={l.has ? 'check' : 'list'} />
              <span className="grow"><b className="t16" style={{ display: 'block' }}>{l.title}</b><span className="note">{sizeOf(l)}</span></span>
            </button>
          ))}
        </div>
      )}
    </Actions>
  );
}

// На главной: последние три и вход во все
export function MyLists({ onNew }: { onNew: () => void }) {
  const nav = useNav();
  const d = useLoad(() => api.lists.mine(), [], 'lists');
  if (!d.data) return null;
  const all = d.data.items.filter((l) => !l.shelf);
  return (
    <>
      {all.slice(0, 3).map((l) => <ListRow key={l.id} l={l} />)}
      {all.length > 3
        ? <LinkRow icon="list" text={tr('Все мои списки')} note={String(all.length)} onClick={() => nav.push({ name: 'lists' })} />
        : <LinkRow icon="plus" text={tr('Новый список')} note={all.length ? undefined : tr('Например, лучшее за год или что показать другу')} onClick={onNew} />}
    </>
  );
}
