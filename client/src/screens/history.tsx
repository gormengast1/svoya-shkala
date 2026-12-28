import { useEffect, useRef, useState } from 'react';
import { api, type EntryPatch, type HistoryItem, type WorkCard } from '../api/index.ts';
import { between, fullDate, today, WEEK_FULL, weekday } from '../format.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import type { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

// Записи на карточке фильма и книги: поправить день, «Нравится», удалить с отменой.

const UNDO_FOR = 5000; // столько же висит тост с «Отменить»
export const say = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

type Patch = (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>;

export function useHistory(toast: ReturnType<typeof useToast>, removed: string) {
  const [removing, setRemoving] = useState<string | null>(null);

  async function patch(h: HistoryItem, p: EntryPatch, done: string) {
    try {
      await api.patchEntry(h.id, p);
      haptic.select();
      toast({ text: done });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, tr('Не сохранилось')) });
    }
    bump();
  }

  // Удаляем не сразу: пока висит «Отменить», запись цела на сервере.
  const removal = useRef<{ timer: number; run: () => void } | null>(null);
  function remove(h: HistoryItem) {
    removal.current?.run();
    setRemoving(h.id);
    const run = () => {
      window.clearTimeout(timer);
      removal.current = null;
      api
        .deleteEntry(h.id)
        .catch((e) => toast({ text: say(e, tr('Не получилось удалить')) }))
        .finally(() => {
          setRemoving((x) => (x === h.id ? null : x));
          bump();
        });
    };
    const timer = window.setTimeout(run, UNDO_FOR);
    removal.current = { timer, run };
    toast({
      text: removed,
      action: {
        text: tr('Отменить'),
        onClick: () => {
          window.clearTimeout(timer);
          removal.current = null;
          setRemoving(null);
        },
      },
    });
  }
  useEffect(() => () => removal.current?.run(), []);

  return { patch, remove, removing };
}

// «Нравится» показываем на фильме, хранится оно на записях: снимаем со всех, ставим на последнюю
export async function toggleLike(c: WorkCard, history: HistoryItem[], patch: Patch, first: () => Promise<void>) {
  if (!history.length) return first();
  if (c.my.liked) await Promise.all(history.filter((h) => h.liked).map((h) => patch(h, { liked: false }, tr('Больше не «Нравится»'))));
  else await patch(history[0]!, { liked: true }, tr('Нравится'));
}

export function Visit({ h, before, rating, onPatch, onRemove, onReview, what = tr('Удалить просмотр') }: {
  h: WorkCard['my']['history'][number];
  before: string | null; // предыдущий просмотр
  rating: number | null;
  onPatch: (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>;
  onRemove: (h: HistoryItem) => void;
  onReview: (h: HistoryItem) => void;
  what?: string;
}) {
  const day = h.watchedOn ? fullDate(h.watchedOn) : tr('День не указан');
  return (
    <div style={{ flexWrap: 'wrap', paddingRight: 4 }}>
      <span className="col grow">
        <span className="t16">{day}</span>
        {h.watchedOn && <span className="note">{WEEK_FULL[weekday(h.watchedOn)]}{before && ', '}{before && tr('через {0}', between(before, h.watchedOn))}</span>}
        <Marks rating={rating} liked={h.liked} rewatch={h.rewatch} inCinema={h.inCinema} />
        {h.hidden && <span className="note row" style={{ gap: 4 }}><Icon name="lock" size={14} />{tr('Только я')}</span>}
      </span>
      <span className="row" style={{ gap: 0 }}>
        <button type="button" className="ib" aria-label={h.review ? tr('Изменить рецензию: {0}', day) : tr('Написать рецензию: {0}', day)} onClick={() => onReview(h)}><Icon name="pencil" /></button>
        <label className="ib">
          <Icon name="calendar" />
          <input
            type="date"
            max={today()}
            defaultValue={h.watchedOn ?? ''}
            key={h.watchedOn}
            aria-label={tr('Сменить день: {0}', day)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            // колесо даты на iPhone шлёт change на каждый поворот: сохраняем, когда закрыли
            onBlur={(e) => {
              const v = e.target.value;
              if (v && v <= today() && v !== h.watchedOn) void onPatch(h, { watchedOn: v }, tr('День изменён'));
            }}
          />
        </label>
        <button type="button" className="ib" aria-label={`${what}: ${day}`} onClick={() => onRemove(h)}><Icon name="trash" /></button>
      </span>
      {h.review && <div style={{ flexBasis: '100%', paddingRight: 12 }}><ReviewText body={h.review} spoiler={h.spoiler} /></div>}
    </div>
  );
}
