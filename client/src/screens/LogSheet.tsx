import { useMemo, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { fullDate, isoDate, rating as fmt, today } from '../format.ts';
import type { IconName } from '../icons-data.ts';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chip } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { RateInput } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { RateNote } from '../ui/RateNote.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

// Начатая рецензия: лист закрыли случайно или Telegram выгрузил приложение, а слова остались.
const DRAFT = 'kk.draft';
export const draft = {
  get(id: string): string {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { id: string; text: string } | null;
      return d?.id === id ? d.text : '';
    } catch {
      return '';
    }
  },
  set(id: string, text: string) {
    try {
      if (text.trim()) localStorage.setItem(DRAFT, JSON.stringify({ id, text }));
      else if (draft.get(id)) localStorage.removeItem(DRAFT);
    } catch {
      /* хранилище закрыто или полно: просто без черновика */
    }
  },
};

// «Записать»: лист снизу. Дата, оценка, в зале, пересмотр, нравится, рецензия.
// Главная кнопка — MainButton Telegram «Записать».
export function LogSheet({ workId, onClose, onDone }: { workId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const d = useLoad(() => api.work(workId), [workId]);
  const c = d.data;
  const peers = useLoad(() => api.peers(workId), [workId]);
  const book = !!c?.reading;
  const seen = (c?.my.history.length ?? 0) > 0;

  const [date, setDate] = useState(today());
  const [value, setValue] = useState<number | null>(null);
  const [inCinema, setInCinema] = useState(false);
  const [rewatch, setRewatch] = useState<boolean | null>(null);
  const [liked, setLiked] = useState(false);
  const [review, setReviewText] = useState(() => draft.get(workId));
  const setReview = (text: string) => (draft.set(workId, text), setReviewText(text));
  const [spoiler, setSpoiler] = useState(false);
  const [hidden, setHidden] = useState(false);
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
          hidden,
          review: review.trim() ? { body: review.trim(), spoiler } : undefined,
          clientId,
        },
        { title: c.title, poster: c.work.posterPath, kind: book ? 'book' : 'film' },
      );
      haptic.ok();
      // записал — из «Хочу» убираем
      const unwanted = c.want && !r.queued && (await api.setWant(workId, false).then(() => true, () => false));
      draft.set(workId, '');
      bump();
      onDone();
      const text = r.queued
        ? tr('Записано. Нет сети — отправим, когда появится')
        : r.label
          ? tr('Записано · {0}', r.label)
          : tr('Записано');
      toast({
        text,
        icon: r.queued ? 'offline' : 'check',
        action: {
          text: tr('Отменить'),
          onClick: () => {
            void api
              .deleteEntry(r.id ?? clientId)
              .then(async () => void (unwanted && !book && (await api.setWant(workId, true))))
              .catch((e) => toast({ text: e instanceof Error ? e.message : tr('Не получилось') }))
              .finally(bump);
          },
        },
      });
    } catch (e) {
      haptic.fail();
      toast({ text: e instanceof Error ? e.message : tr('Не получилось записать') });
      setSaving(false);
    }
  }

  useChrome({
    back: onClose,
    main: c ? { text: value == null ? tr('Записать без оценки') : tr('Записать · {0}', fmt(value)), onClick: save, progress: saving } : null,
  });

  const yesterday = isoDate(new Date(Date.now() - 86_400_000));
  const flag = (on: boolean, set: (v: boolean) => void, icon: IconName, text: string) => (
    <Chip on={on} onClick={() => set(!on)}><Icon name={icon} size={16} fill={on && icon === 'like'} />{text}</Chip>
  );

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" aria-label={tr('Запись')} role="dialog" aria-modal="true">
        {d.error && !c ? <ErrorBox error={d.error} retry={d.reload} /> : null}
        {!c && !d.error ? <Skeleton rows={2} /> : null}
        {c && (
          <>
            <div className="top">
              <Poster title={c.title} path={c.work.posterPath} author={book ? (c.work.directors?.join(', ') ?? '') : undefined} w={56} />
              <div className="col grow">
                <h2>{c.title}</h2>
                <span className="note">{[c.work.directors?.join(', '), c.work.year].filter(Boolean).join(', ')}</span>
              </div>
              <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
            </div>

            <div className="chips wrap" role="group" aria-label={book ? tr('Когда дочитал') : tr('Когда')}>
              <Chip on={date === today()} onClick={() => setDate(today())}>{tr('Сегодня')}</Chip>
              <Chip on={date === yesterday} onClick={() => setDate(yesterday)}>{tr('Вчера')}</Chip>
              <label className={`chip${date !== today() && date !== yesterday ? ' on' : ''}`}>
                <span>{date !== today() && date !== yesterday ? fullDate(date) : tr('Другой день')}</span>
                <input
                  type="date"
                  value={date}
                  max={today()}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  aria-label={book ? tr('Когда дочитал') : tr('Дата просмотра')}
                />
              </label>
            </div>

            <div>
              <div className="rate">
                <RateInput value={value} onChange={setValue} />
                <b>{value == null ? '' : fmt(value)}</b>
              </div>
              <RateNote value={value} counts={c.my.scale} peers={peers.data} />
            </div>

            <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
              {flag(liked, setLiked, 'like', tr('Нравится'))}
              {flag(isRewatch, setRewatch, 'rewatch', tr('Повтор'))}
              {!book && flag(inCinema, setInCinema, 'ticket', tr('В зале'))}
              {!api.demo && flag(hidden, setHidden, 'lock', tr('Только я'))}
            </div>

            <textarea className="fld" placeholder={book ? tr('Пара слов о книге') : tr('Пара слов о фильме')} aria-label={tr('Рецензия')} value={review} maxLength={20000} onChange={(e) => setReview(e.target.value)} />
            {review.trim() && (
              <div className="chips wrap"><Chip on={spoiler} onClick={() => setSpoiler(!spoiler)}>{tr('Есть спойлеры')}</Chip></div>
            )}
          </>
        )}
      </section>
    </>
  );
}
