import { useMemo, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel, rating as fmt, today } from '../format.ts';
import { stepIndex } from '@domain/scale.ts';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Peers } from '../ui/Peers.tsx';
import { Pic } from '../ui/Pic.tsx';
import { ScaleInput } from '../ui/ScaleInput.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { usePosterLook } from '../ui/usePosterLook.ts';

// «Записать»: лист снизу. Дата, оценка, в зале, пересмотр, нравится, рецензия.
// Главная кнопка — MainButton Telegram «Записать».
export function LogSheet({ workId, rating = null, onClose, onDone }: { workId: string; rating?: number | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const d = useLoad(() => api.work(workId), [workId]);
  const c = d.data;
  const peers = useLoad(() => api.peers(workId), [workId]);
  const look = usePosterLook(c?.work.posterPath);
  const seen = (c?.my.history.length ?? 0) > 0;

  const [date, setDate] = useState(today());
  const [value, setValue] = useState<number | null>(rating);
  const [inCinema, setInCinema] = useState(false);
  const [rewatch, setRewatch] = useState<boolean | null>(null);
  const [liked, setLiked] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [review, setReview] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [saving, setSaving] = useState(false);
  const clientId = useMemo(() => crypto.randomUUID(), []);
  const isRewatch = rewatch ?? seen;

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
    main: c ? { text: value == null ? 'Записать без оценки' : `Записать · ${fmt(value)}`, onClick: save, progress: saving, tone: 'ink' } : null,
  });

  const same = (value != null && peers.data?.[stepIndex(value)]) || [];
  const prev = c?.my.history.find((h) => h.rating != null);

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet fc" style={look.style} aria-label="Запись" role="dialog" aria-modal="true">
        <div className="grabber" />
        {d.error && !c ? <ErrorBox error={d.error} retry={d.reload} /> : null}
        {c && (
          <>
            <div className="row" style={{ marginTop: -8 }}>
              <Pic title={c.title} path={c.work.posterPath} w={48} />
              <div className="col grow" style={{ gap: 2 }}>
                <span className="name">{c.title}</span>
                <label className="link-btn note" style={{ position: 'relative' }}>
                  <Icon name="time" size={18} />
                  <span className="seg">{dayLabel(date)} · изменить</span>
                  <input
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

            <div className="col">
              <div className="row" style={{ alignItems: 'baseline', gap: 12 }}>
                <span className={`bignum${value == null ? ' none' : ''}`}>{value == null ? 'Без оценки' : fmt(value)}</span>
                {prev && <span className="note grow">было {fmt(prev.rating)}</span>}
                {value != null && (
                  <button type="button" className="link" style={{ marginLeft: 'auto' }} onClick={() => (haptic.select(), setValue(null))}>
                    Убрать
                  </button>
                )}
              </div>
              <ScaleInput counts={c.my.scale} saved={c.my.rating} value={value} onChange={setValue} height={56} />
              {same.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <h2>Наравне с</h2>
                  <Peers items={same} w={72} animateKey={value!} sub={(x) => x.year} />
                </div>
              )}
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
