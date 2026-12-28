import { useState } from 'react';
import { LIST_NOTE, LIST_TITLE } from '@domain/lists.ts';
import { api, type ListForm as Form, type ListLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { useLoad } from '../store.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chip, LinkRow } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

const size = (n: number) => (n ? tr('В списке: {0}', n) : tr('Пока пусто'));

// Строка списка: первые постеры стопкой, название, сколько внутри
export function ListRow({ l, author = false }: { l: ListLite; author?: boolean }) {
  const nav = useNav();
  return (
    <button className="lrow" onClick={() => nav.push({ name: 'list', id: l.id })}>
      <span className="fan" aria-hidden="true">{l.posters.length ? l.posters.slice(0, 3).map((p, i) => <Poster key={i} title="" path={p} w={32} />) : <Icon name="list" />}</span>
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{l.title}</b>
        <span className="note row" style={{ gap: 4 }}>{l.hidden && <Icon name="lock" size={14} />}{author ? `${l.name} · ${size(l.count)}` : size(l.count)}</span>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}

// Новый список или правка
export function ListForm({ old, id, workId, onClose, onDone }: { old?: Form; id?: string; workId?: string; onClose: () => void; onDone?: (id: string) => void }) {
  const { busy, act } = useAct();
  const [f, setF] = useState<Form>(old ?? { title: '', note: '', ranked: false, hidden: false });
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  async function save() {
    const b = { ...f, title: f.title.trim(), note: f.note.trim() };
    let made = id ?? '';
    const ok = await act(async () => {
      if (id) await api.lists.edit(id, b);
      else made = (await api.lists.create(b, workId)).id;
    }, id ? tr('Сохранено') : tr('Список создан'));
    if (ok) (onClose(), onDone?.(made));
  }
  useChrome({ back: onClose, main: { text: id ? tr('Сохранить') : tr('Создать список'), disabled: !f.title.trim(), progress: busy, onClick: () => void save() } });
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={id ? tr('Изменить список') : tr('Новый список')}>
        <div className="row">
          <h2 className="grow">{id ? tr('Изменить список') : tr('Новый список')}</h2>
          <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <input className="fld" autoFocus placeholder={tr('Название списка')} aria-label={tr('Название списка')} value={f.title} maxLength={LIST_TITLE} onChange={(e) => set({ title: e.target.value })} />
        <textarea className="fld" rows={3} placeholder={tr('О чём он, если хочешь')} aria-label={tr('Описание списка')} value={f.note} maxLength={LIST_NOTE} onChange={(e) => set({ note: e.target.value })} />
        <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
          <Chip on={f.ranked} onClick={() => set({ ranked: !f.ranked })}>{tr('По местам')}</Chip>
          <Chip on={f.hidden} onClick={() => set({ hidden: !f.hidden })}><Icon name="lock" size={16} />{tr('Только я')}</Chip>
        </div>
      </section>
    </>
  );
}

// С карточки фильма или книги: в какие списки положить
export function AddToList({ workId, title, onClose }: { workId: string; title: string; onClose: () => void }) {
  const d = useLoad(() => api.lists.mine(workId), [workId]);
  const { busy, act } = useAct();
  const [fresh, setFresh] = useState(false);
  if (fresh || d.data?.items.length === 0) return <ListForm workId={workId} onClose={onClose} />;
  return (
    <Actions title={tr('В список')} onClose={onClose} items={d.data ? [{ text: tr('Новый список'), icon: 'plus', onClick: () => setFresh(true) }] : []}>
      <p className="note">{title}</p>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {d.data && (
        <div className="list">
          {d.data.items.map((l) => (
            <button key={l.id} role="checkbox" aria-checked={l.has} disabled={busy} onClick={() => void act(() => api.lists.put(l.id, workId, !l.has))}>
              <Icon name={l.has ? 'check' : 'list'} />
              <span className="grow"><b className="t16" style={{ display: 'block' }}>{l.title}</b><span className="note">{size(l.count)}</span></span>
            </button>
          ))}
        </div>
      )}
    </Actions>
  );
}

// На главной: последние три и вход во все
export function MyLists() {
  const nav = useNav();
  const d = useLoad(() => api.lists.mine(), [], 'lists');
  const [fresh, setFresh] = useState(false);
  if (!d.data) return null;
  const all = d.data.items;
  return (
    <>
      {all.slice(0, 3).map((l) => <ListRow key={l.id} l={l} />)}
      {all.length > 3
        ? <LinkRow icon="list" text={tr('Все мои списки')} note={String(all.length)} onClick={() => nav.push({ name: 'lists' })} />
        : <LinkRow icon="plus" text={tr('Новый список')} note={all.length ? undefined : tr('Например, лучшее за год или что показать другу')} onClick={() => setFresh(true)} />}
      {fresh && <ListForm onClose={() => setFresh(false)} onDone={(id) => nav.push({ name: 'list', id })} />}
    </>
  );
}
