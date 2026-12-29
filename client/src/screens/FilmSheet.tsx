import { useState } from 'react';
import { api, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { undoGone } from '../ui/undo.ts';
import type { IconName } from '../icons-data.ts';
import { mark } from './Film.tsx';
import { say } from './history.tsx';
import { tr } from '../i18n.ts';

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

  const series = c.work.kind === 'series'; // у него полка на самой карточке, а «Любимые» — только фильмы
  const history = c.my.history;
  const seen = history.length > 0 || value != null;
  const favorites = mine.data?.favorites.map((f) => f.id) ?? [];
  const favorite = favorites.includes(id);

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

  function watched() {
    if (!seen) return void act(() => mark(id, c, null, false), tr('Отметили, что смотрел'));
    if (history.some((h) => h.watchedOn || h.review)) return toast({ bad: true, text: tr('Это есть в дневнике. Удали просмотр на карточке') });
    void act(() => Promise.all(history.map((h) => api.deleteEntry(h.id))), tr('Больше не «Смотрел»'));
  }

  function toggleFavorite() {
    if (!favorite && favorites.length >= 4) return toast({ bad: true, text: tr('Уже четыре любимых. Сначала убери один') });
    void act(() => api.setFavorites(favorite ? favorites.filter((x) => x !== id) : [...favorites, id]), favorite ? tr('Убрали из любимых') : tr('Теперь в любимых'));
  }

  const item = (icon: IconName, text: string, onClick: () => void, off = false, fill = false) => (
    <button disabled={busy || off} onClick={onClick}>
      <Icon name={icon} fill={fill} />
      <span className="grow t16">{text}</span>
    </button>
  );

  return (
    <Sheet label={c.title} onClose={onClose}>
        <SheetHead title={c.title} onClose={onClose} />
        <div className="list">
          {item('diary', series ? tr('Записать весь сериал') : seen ? tr('Записать ещё раз') : tr('Записать просмотр'), () => (onClose(), nav.log(id)))}
          {item('watched', seen ? tr('Убрать отметку «Смотрел»') : series ? tr('Смотрел весь, не помню когда') : tr('Смотрел, не помню когда'), watched)}
          {!series && item('want', c.want ? tr('Убрать из «Хочу посмотреть»') : tr('Хочу посмотреть'), () => void act(() => api.setWant(id, !c.want), c.want ? tr('Убрали из «Хочу посмотреть»') : tr('Добавили в «Хочу посмотреть»')), false, c.want)}
          {!series && item('star', favorite ? tr('Убрать из любимых') : tr('В любимые'), toggleFavorite, !seen || !mine.data, favorite)}
          {item('minus', tr('Убрать оценку'), () => (onRate(null), onClose()), value == null)}
        </div>
    </Sheet>
  );
}
