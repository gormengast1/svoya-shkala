import { useState } from 'react';
import { api, type EntryPatch, type HistoryItem, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { RateInput } from '../ui/Marks.tsx';
import { RateNote } from '../ui/RateNote.tsx';
import { useToast } from '../ui/Toast.tsx';

// Всё, что можно сделать с фильмом: «смотрел», «нравится», «хочу», оценка, запись в дневник, любимые.
export function FilmSheet({ id, c, value, onRate, onPatch, onClose }: {
  id: string;
  c: WorkCard;
  value: number | null;
  onRate: (v: number | null) => void;
  onPatch: (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>;
  onClose: () => void;
}) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const peers = useLoad(() => api.peers(id), [id]);
  const mine = useLoad(() => api.profile(), []);
  useChrome({ back: onClose });

  const history = c.my.history;
  const seen = history.length > 0 || value != null;
  const favorites = mine.data?.favorites.map((f) => f.id) ?? [];
  const favorite = favorites.includes(id);

  async function act(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      haptic.select();
      if (done) toast({ text: done });
    } catch (e) {
      haptic.fail();
      toast({ text: e instanceof Error ? e.message : 'Не получилось' });
    } finally {
      setBusy(false);
      bump();
    }
  }

  // «Смотрел» и «нравится» без просмотра заводят запись без даты: в дневник она не попадает
  const mark = async (liked: boolean) => {
    await api.createEntry(
      { workId: id, watchedOn: null, rating: value, rewatch: false, liked, inCinema: false, clientId: crypto.randomUUID() },
      { title: c.title, poster: c.work.posterPath },
    );
    if (c.want) await api.setWant(id, false);
  };

  function watched() {
    if (!seen) return void act(() => mark(false));
    if (history.some((h) => h.watchedOn || h.review)) return toast({ text: 'Фильм есть в дневнике. Удали просмотр на карточке' });
    void act(() => Promise.all(history.map((h) => api.deleteEntry(h.id))), 'Больше не «Смотрел»');
  }

  // «Нравится» показываем на фильме, хранится оно на просмотрах: снимаем со всех, ставим на последний
  function like() {
    if (!history.length) return void act(() => mark(true));
    if (c.my.liked) void Promise.all(history.filter((h) => h.liked).map((h) => onPatch(h, { liked: false }, 'Больше не «Нравится»')));
    else void onPatch(history[0]!, { liked: true }, 'Нравится');
  }

  function toggleFavorite() {
    if (busy) return;
    if (!favorite && favorites.length >= 4) return toast({ text: 'Уже четыре любимых. Сначала убери один' });
    void act(() => api.setFavorites(favorite ? favorites.filter((x) => x !== id) : [...favorites, id]), favorite ? 'Убрали из любимых' : 'Теперь в любимых');
  }

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={c.title}>
        <h2>{c.title}</h2>
        <div className="big">
          <button aria-pressed={seen} disabled={busy} onClick={watched}>
            <Icon name={seen ? 'watched-solid' : 'watched'} size={34} />Смотрел
          </button>
          <button aria-pressed={c.my.liked} disabled={busy} onClick={like}>
            <Icon name={c.my.liked ? 'like-solid' : 'like'} size={34} />Нравится
          </button>
          <button aria-pressed={c.want} disabled={busy} onClick={() => void act(() => api.setWant(id, !c.want))}>
            <Icon name={c.want ? 'want-solid' : 'want'} size={34} />Хочу
          </button>
        </div>
        <div className="rate">
          <RateInput value={value} onChange={onRate} />
          <RateNote value={value} counts={c.my.scale} peers={peers.data} />
        </div>
        <div className="rows">
          <button className="item" onClick={() => (onClose(), nav.log(id))}>
            <Icon name="diary" />
            <span className="grow">{seen ? 'Записать ещё раз' : 'Записать в дневник'}</span>
          </button>
          {/* строки всегда на месте: лист не должен менять высоту, пока ставят оценку */}
          <button className="item" disabled={!seen || !mine.data} onClick={toggleFavorite}>
            <Icon name="film" />
            <span className="grow">{favorite ? 'Убрать из любимых' : 'В любимые'}</span>
          </button>
          <button className="item" disabled={value == null} onClick={() => onRate(null)}>
            <Icon name="minus" />
            <span className="grow">Убрать оценку</span>
          </button>
        </div>
      </section>
    </>
  );
}
