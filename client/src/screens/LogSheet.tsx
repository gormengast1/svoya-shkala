import { useMemo, useRef, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel, rating as fmt, today } from '../format.ts';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { RatingInput } from '../ui/RatingInput.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { percentile, percentileLabel, scaleState } from '@domain/scale.ts';

// «Записать»: лист снизу. Дата, оценка, в зале, пересмотр, нравится, рецензия.
// Главная кнопка — MainButton Telegram «Записать».
export function LogSheet({ workId, onClose, onDone }: { workId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const d = useLoad(() => api.work(workId), [workId]);
  const c = d.data;
  const seen = (c?.my.history.length ?? 0) > 0;

  const [date, setDate] = useState(today());
  const [value, setValue] = useState<number | null>(null);
  const [inCinema, setInCinema] = useState(false);
  const [rewatch, setRewatch] = useState<boolean | null>(null);
  const [liked, setLiked] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [review, setReview] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [saving, setSaving] = useState(false);
  const dateRef = useRef<HTMLInputElement>(null);
  const clientId = useMemo(() => crypto.randomUUID(), []);
  const isRewatch = rewatch ?? seen;

  // подпись под оценкой сразу, пока ведёшь пальцем — по той же формуле, что на сервере
  const live = useMemo(() => {
    if (value == null || !c?.my.scale) return null;
    const counts = [...c.my.scale];
    counts[Math.round(value * 2) - 1]! += 1;
    return scaleState(counts).ready ? percentileLabel(percentile(counts, value)) : null;
  }, [value, c]);

  async function save() {
    if (!c) return;
    setSaving(true);
    try {
      const r = await api.createEntry(
        {
          workId,
          watchedOn: date,
          rating: value,
          rewatch: isRewatch,
          liked,
          inCinema,
          review: review.trim() ? { body: review.trim(), spoiler } : undefined,
          clientId,
        },
        { title: c.title, poster: c.work.posterPath },
      );
      haptic.ok();
      // записал — из «Хочу» убираем
      if (c.want && !r.queued) await api.setWant(workId, false).catch(() => {});
      bump();
      onDone();
      const text = r.queued
        ? 'Записано. Нет сети — отправим, когда появится'
        : r.label
          ? `Записано · ${r.label}`
          : r.scale && !r.scale.ready
            ? `Записано. До твоей шкалы ещё ${r.scale.ratingsLeft || r.scale.distinctLeft}`
            : 'Записано';
      toast({
        text,
        icon: r.queued ? 'offline' : 'watched-solid',
        action: {
          text: 'Отменить',
          onClick: () => {
            void api.deleteEntry(r.id ?? clientId).then(bump);
          },
        },
      });
    } catch (e) {
      haptic.fail();
      toast({ text: e instanceof Error ? e.message : 'Не получилось записать' });
      setSaving(false);
    }
  }

  useChrome({
    back: onClose,
    main: c ? { text: 'Записать', onClick: save, progress: saving } : null,
  });

  const prev = c?.my.history.find((h) => h.rating != null);

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" aria-label="Запись" role="dialog" aria-modal="true">
        <div className="grabber" />
        {d.error && !c ? <ErrorBox error={d.error} retry={d.reload} /> : null}
        {c && (
          <>
            <div className="row" style={{ marginTop: -8 }}>
              <Poster title={c.title} path={c.work.posterPath} w={48} />
              <div className="col grow" style={{ gap: 2 }}>
                <span className="D" style={{ fontSize: 20, lineHeight: '22px', overflowWrap: 'anywhere' }}>{c.title}</span>
                <label className="link-btn sm t2" style={{ position: 'relative' }}>
                  <Icon name="time" size={18} />
                  <span className="seg">{dayLabel(date)} · изменить</span>
                  <input
                    ref={dateRef}
                    type="date"
                    value={date}
                    max={today()}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    aria-label="Дата просмотра"
                    style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%' }}
                  />
                </label>
              </div>
            </div>

            <div className="col" style={{ gap: 8 }}>
              <div className="row" style={{ alignItems: 'baseline', gap: 8, minHeight: 48 }}>
                <span className="D num" style={{ fontSize: 48, lineHeight: '48px', color: value == null ? 'var(--text3)' : 'var(--tomatoInk)' }}>
                  {value == null ? '—' : fmt(value)}
                </span>
                <span className="grow">{value == null ? 'без оценки' : (live ?? '')}</span>
                {prev && <span className="sm t3 num">было {fmt(prev.rating)}</span>}
              </div>
              <RatingInput value={value} onChange={setValue} />
              <span className="sm t3">Веди пальцем, шаг — пол-звезды. Нажми ещё раз, чтобы снять оценку</span>
            </div>

            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button className="chip" aria-pressed={inCinema} onClick={() => (haptic.select(), setInCinema(!inCinema))}>
                <Icon name="ticket" size={18} />В зале
              </button>
              <button className="chip" aria-pressed={isRewatch} onClick={() => (haptic.select(), setRewatch(!isRewatch))}>
                <Icon name="rewatch" size={18} />Пересмотр
              </button>
              <button className="chip" aria-pressed={liked} onClick={() => (haptic.select(), setLiked(!liked))}>
                <Icon name={liked ? 'like-solid' : 'like'} size={18} />Нравится
              </button>
              <button className="chip" aria-pressed={showReview} onClick={() => setShowReview(!showReview)}>
                <Icon name="review" size={18} />Рецензия
              </button>
            </div>

            {showReview && (
              <div className="col" style={{ gap: 8 }}>
                <textarea
                  className="review"
                  placeholder="Пара слов для себя или друзей"
                  aria-label="Рецензия"
                  value={review}
                  maxLength={20000}
                  onChange={(e) => setReview(e.target.value)}
                  autoFocus
                />
                <label className="row sm t2" style={{ minHeight: 44, gap: 8 }}>
                  <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} style={{ width: 20, height: 20 }} />
                  Есть спойлеры
                </label>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
