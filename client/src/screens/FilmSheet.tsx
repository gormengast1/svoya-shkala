import { useState } from 'react';
import { api, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import type { IconName } from '../icons-data.ts';
import { mark } from './Film.tsx';
import { say } from './history.tsx';

// «…» на карточке: то, что делают редко. Оценка, «нравится» и запись — прямо на экране.
export function FilmSheet({ id, c, value, onRate, onClose }: {
  id: string;
  c: WorkCard;
  value: number | null;
  onRate: (v: number | null) => void;
  onClose: () => void;
}) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const mine = useLoad(() => api.profile(), [], 'profile');
  useChrome({ back: onClose });

  const history = c.my.history;
  const seen = history.length > 0 || value != null;
  const favorites = mine.data?.favorites.map((f) => f.id) ?? [];
  const favorite = favorites.includes(id);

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

  function watched() {
    if (!seen) return void act(() => mark(id, c, null, false), 'Отметили, что смотрел');
    if (history.some((h) => h.watchedOn || h.review)) return toast({ text: 'Фильм есть в дневнике. Удали просмотр на карточке' });
    void act(() => Promise.all(history.map((h) => api.deleteEntry(h.id))), 'Больше не «Смотрел»');
  }

  function toggleFavorite() {
    if (!favorite && favorites.length >= 4) return toast({ text: 'Уже четыре любимых. Сначала убери один' });
    void act(() => api.setFavorites(favorite ? favorites.filter((x) => x !== id) : [...favorites, id]), favorite ? 'Убрали из любимых' : 'Теперь в любимых');
  }

  const item = (icon: IconName, text: string, onClick: () => void, off = false, fill = false) => (
    <button disabled={busy || off} onClick={onClick}>
      <Icon name={icon} fill={fill} />
      <span className="grow t16">{text}</span>
    </button>
  );

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={c.title}>
        <h2>{c.title}</h2>
        <div className="list">
          {item('diary', seen ? 'Записать ещё раз' : 'Записать просмотр', () => (onClose(), nav.log(id)))}
          {item('watched', seen ? 'Убрать отметку «Смотрел»' : 'Смотрел, не помню когда', watched)}
          {item('want', c.want ? 'Убрать из «Хочу посмотреть»' : 'Хочу посмотреть', () => void act(() => api.setWant(id, !c.want), c.want ? 'Убрали из «Хочу посмотреть»' : 'Добавили в «Хочу посмотреть»'), false, c.want)}
          {item('star', favorite ? 'Убрать из любимых' : 'В любимые', toggleFavorite, !seen || !mine.data, favorite)}
          {item('minus', 'Убрать оценку', () => (onRate(null), onClose()), value == null)}
        </div>
      </section>
    </>
  );
}
