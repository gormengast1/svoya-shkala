import { useContext, useEffect, useState } from 'react';
import { api, type Shelf, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { MeCtx, useNav } from '../nav.tsx';
import { shrink } from '../photo.ts';
import { dropFile, hasFile } from '../reader/storage.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import type { IconName } from '../icons-data.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { undoGone } from '../ui/undo.ts';
import { AddToList } from '../lists/bits.tsx';
import { say } from './history.tsx';
import { tr } from '../i18n.ts';

// «…» на карточке книги: полки, своё фото обложки, число страниц.
export function BookSheet({ id, c, onClose }: { id: string; c: WorkCard; onClose: () => void }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [listing, setListing] = useState(false);
  useChrome({ back: onClose });
  const r = c.reading!;
  const me = useContext(MeCtx);
  const uid = me?.reader ? me.id : null;
  const [stored, setStored] = useState(false);
  useEffect(() => {
    if (uid) hasFile(uid, id).then(setStored, () => {});
  }, [uid, id]);

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      const r = await fn();
      haptic.select();
      toast({ text: done, action: undoGone(toast, r) });
      onClose();
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не получилось')) });
      setBusy(false);
    }
    bump();
  }
  const move = (status: Shelf, done: string) => () => void act(() => api.setBook(id, { status }), done);

  const item = (icon: IconName, text: string, onClick: () => void) => (
    <button disabled={busy} onClick={onClick}>
      <Icon name={icon} />
      <span className="grow t16">{text}</span>
    </button>
  );
  const open = r.status === 'in_progress' || r.status === 'paused' || r.status === 'dropped';

  if (listing) return <AddToList book workId={id} title={c.title} onClose={onClose} />;

  return (
    <Sheet label={c.title} onClose={onClose}>
        <SheetHead title={c.title} onClose={onClose} />
        <div className="list">
          {!api.demo && item('list', tr('На полку'), () => setListing(true))}
          {r.status === 'want' && item('up', r.next ? tr('Снять с первого места') : tr('Поставить первой'), () => void act(() => api.markBook(id, { next: !r.next }), r.next ? tr('Книга снова в общем порядке') : tr('Эта книга следующая')))}
          {r.status === 'done' && item('rewatch', tr('Перечитать'), () => void act(() => api.setBook(id, { status: 'in_progress', page: 0 }), tr('Читаешь заново')))}
          {open && item('book', r.pages ? tr('Страница и число страниц') : tr('Указать число страниц'), () => (onClose(), nav.page(id)))}
          {r.status === 'in_progress' && item('clock', tr('Отложить на время'), move('paused', tr('Отложили')))}
          {open && r.status !== 'dropped' && item('close', tr('Бросил'), move('dropped', tr('Отметили, что бросил')))}
          <label className={busy ? 'off' : undefined}>
            <Icon name="upload" />
            <span className="grow t16">{r.ownCover ? tr('Заменить своё фото обложки') : tr('Поставить своё фото обложки')}</span>
            <input
              type="file"
              accept="image/*"
              className="over"
              disabled={busy}
              aria-label={tr('Фото обложки')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void act(async () => api.setCover(id, await shrink(f)), tr('Обложка поменялась'));
              }}
            />
          </label>
          {r.ownCover && item('rewatch', tr('Вернуть прежнюю обложку'), () => void act(() => api.dropCover(id), tr('Вернули прежнюю обложку')))}
          {stored && item('close', tr('Убрать файл из телефона'), () => void act(() => dropFile(uid!, id), tr('Файл убран, место осталось')))}
          {open && item('trash', tr('Убрать из библиотеки'), () => void act(() => api.removeBook(id), tr('Убрали из библиотеки')))}
        </div>
    </Sheet>
  );
}
