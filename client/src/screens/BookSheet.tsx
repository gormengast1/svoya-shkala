import { useState } from 'react';
import { api, type Shelf, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { shrink } from '../photo.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import type { IconName } from '../icons-data.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';

// «…» на карточке книги: полки, своё фото обложки, число страниц.
export function BookSheet({ id, c, onClose }: { id: string; c: WorkCard; onClose: () => void }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  useChrome({ back: onClose });
  const r = c.reading!;

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      haptic.select();
      toast({ text: done });
      onClose();
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, 'Не получилось') });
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

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={c.title}>
        <h2>{c.title}</h2>
        <div className="list">
          {r.status === 'done' && item('rewatch', 'Перечитать', () => void act(() => api.setBook(id, { status: 'in_progress', page: 0 }), 'Читаешь заново'))}
          {open && item('book', r.pages ? 'Страница и число страниц' : 'Указать число страниц', () => (onClose(), nav.page(id)))}
          {r.status === 'in_progress' && item('clock', 'Отложить на время', move('paused', 'Отложили'))}
          {open && r.status !== 'dropped' && item('close', 'Бросил', move('dropped', 'Отметили, что бросил'))}
          <label className={busy ? 'off' : undefined}>
            <Icon name="upload" />
            <span className="grow t16">{r.ownCover ? 'Заменить своё фото обложки' : 'Поставить своё фото обложки'}</span>
            <input
              type="file"
              accept="image/*"
              className="over"
              disabled={busy}
              aria-label="Фото обложки"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void act(async () => api.setCover(id, await shrink(f)), 'Обложка поменялась');
              }}
            />
          </label>
          {r.ownCover && item('rewatch', 'Вернуть прежнюю обложку', () => void act(() => api.dropCover(id), 'Вернули прежнюю обложку'))}
          {open && item('trash', 'Убрать из библиотеки', () => void act(() => api.removeBook(id), 'Убрали из библиотеки'))}
        </div>
      </section>
    </>
  );
}
