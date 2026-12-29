import { useEffect, useRef, useState } from 'react';
import { api, type WorkCard } from '../api/index.ts';
import { rating as fmt } from '../format.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import type { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

const SAVE_AFTER = 700; // палец ещё может ехать: сохраняем, когда остановился

// Оценка фильма. Есть просмотр: правим ту запись, чья оценка действует.
// Нет: оценка заводит «смотрел» без даты, как и в Letterboxd; в дневник попадает только «Записать».
export function useRating(id: string, c: WorkCard | null, toast: ReturnType<typeof useToast>) {
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  const card = useRef(c);
  card.current = c;
  const made = useRef<string | null>(null); // запись, которую завели мы, пока карточка не перечиталась
  const job = useRef<{ timer: number; run: () => void } | null>(null);
  const saved = useRef<number | null | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  const undo = useRef<number | null>(null); // оценка до серии нажатий
  const value = draft !== undefined ? draft : (c?.my.rating ?? null);
  const shown = useRef(value); // «Вернуть» жмут из тоста, созданного раньше: берём то, что на экране сейчас
  shown.current = value;

  // сервер прислал карточку после сохранения: дальше верим ей
  useEffect(() => {
    if (c?.my.history.length) made.current = null;
    if (saved.current === undefined) return;
    const s = saved.current;
    saved.current = undefined;
    setDraft((x) => (x === s ? undefined : x));
  }, [c]);

  async function write(v: number | null) {
    const now = card.current!;
    const target = now.my.ratedEntry ?? now.my.history[0]?.id ?? made.current;
    if (target) return api.patchEntry(target, { rating: v });
    if (v == null) return;
    const r = await api.createEntry(
      { workId: id, watchedOn: null, rating: v, rewatch: false, liked: false, inCinema: false, clientId: crypto.randomUUID() },
      { title: now.title, poster: now.work.posterPath, kind: now.reading ? 'book' : 'film' },
    );
    made.current = r.id;
    if (now.want && !r.queued) await api.setWant(id, false).catch(() => {});
    if (r.queued) toast({ text: tr('Нет связи. Оценка отправится сама'), icon: 'offline' });
  }

  function set(v: number | null) {
    if (job.current) window.clearTimeout(job.current.timer);
    else undo.current = shown.current;
    const was = undo.current;
    setDraft(v);
    const run = () => {
      window.clearTimeout(timer);
      job.current = null;
      if (v === was) return setDraft(undefined);
      queue.current = queue.current.then(async () => {
        try {
          await write(v);
          saved.current = v;
          if (was != null) toast({ text: v == null ? tr('Оценка убрана') : tr('Оценка {0}', fmt(v)), action: { text: tr('Вернуть {0}', fmt(was)), onClick: () => set(was) } });
        } catch (e) {
          haptic.fail();
          setDraft((x) => (x === v ? undefined : x));
          toast({ bad: true, text: tr('Оценка не сохранилась. {0}', e instanceof Error ? e.message : '').trim() });
        }
        bump();
      });
    };
    const timer = window.setTimeout(run, SAVE_AFTER);
    job.current = { timer, run };
  }

  // ушли с экрана или свернули Telegram раньше паузы — сохраняем сразу
  useEffect(() => {
    const now = () => document.hidden && job.current?.run();
    document.addEventListener('visibilitychange', now);
    return () => {
      document.removeEventListener('visibilitychange', now);
      job.current?.run();
    };
  }, []);

  return { value, set };
}
