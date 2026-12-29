import { useMemo, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { draft, useDraft } from '../draft.ts';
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
import { Sheet } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

interface Filled { day: string; date: string; value: number | null; inCinema: boolean; rewatch: boolean | null; liked: boolean; spoiler: boolean; hidden: boolean }
function begun(workId: string): Filled | null {
  try {
    const f = JSON.parse(draft.get(`log.${workId}`) ?? 'null') as Filled | null;
    return f?.day === today() ? f : null;
  } catch {
    return null;
  }
}

// «Записать»: лист снизу. Дата, оценка, в зале, пересмотр, нравится, рецензия.
// Главная кнопка — MainButton Telegram «Записать».
export function LogSheet({ workId, onClose, onDone }: { workId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  // карточка уже в памяти: записать можно и без связи
  const d = useLoad(() => api.work(workId), [workId], `work.${workId}`);
  const c = d.data;
  const peers = useLoad(() => api.peers(workId), [workId]);
  const book = !!c?.reading;
  const series = c?.work.kind === 'series';
  const seen = (c?.my.history.length ?? 0) > 0;

  const words = useDraft(workId);
  const review = words.text;
  // отметки помним до конца дня: завтра «сегодня» уже другое
  const [f, setF] = useState<Filled>(() => begun(workId) ?? { day: today(), date: today(), value: null, inCinema: false, rewatch: null, liked: false, spoiler: false, hidden: false });
  const { date, value, inCinema, rewatch, liked, spoiler, hidden } = f;
  const put = (p: Partial<Filled>) => {
    const next = { ...f, ...p };
    draft.set(`log.${workId}`, JSON.stringify(next));
    setF(next);
  };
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
        { title: c.title, poster: c.work.posterPath, kind: book ? 'book' : series ? 'series' : 'film' },
      );
      haptic.ok();
      // записал — из «Хочу» убираем
      const unwanted = c.want && !r.queued && (await api.setWant(workId, false).then(() => true, () => false));
      words.done();
      draft.set(`log.${workId}`, null);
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
              .deleteEntry(r.id ?? clientId, true)
              .then(async () => void (unwanted && !book && (await api.setWant(workId, true))))
              .catch((e) => toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') }))
              .finally(bump);
          },
        },
      });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось записать') });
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
    <Sheet label={tr('Запись')} onClose={onClose}>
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
              <Chip on={date === today()} onClick={() => put({ date: today() })}>{tr('Сегодня')}</Chip>
              <Chip on={date === yesterday} onClick={() => put({ date: yesterday })}>{tr('Вчера')}</Chip>
              <label className={`chip${date !== today() && date !== yesterday ? ' on' : ''}`}>
                <span>{date !== today() && date !== yesterday ? fullDate(date) : tr('Другой день')}</span>
                <input
                  type="date"
                  value={date}
                  max={today()}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  onChange={(e) => e.target.value && put({ date: e.target.value })}
                  aria-label={book ? tr('Когда дочитал') : tr('Дата просмотра')}
                />
              </label>
            </div>

            <div>
              <div className="rate">
                <RateInput value={value} onChange={(v) => put({ value: v })} />
                <b>{value == null ? '' : fmt(value)}</b>
              </div>
              <RateNote value={value} counts={c.my.scale} peers={peers.data} />
            </div>

            <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
              {flag(liked, (v) => put({ liked: v }), 'like', tr('Нравится'))}
              {flag(isRewatch, (v) => put({ rewatch: v }), 'rewatch', tr('Повтор'))}
              {!book && !series && flag(inCinema, (v) => put({ inCinema: v }), 'ticket', tr('В зале'))}
              {!api.demo && flag(hidden, (v) => put({ hidden: v }), 'lock', tr('Только я'))}
            </div>

            <textarea className="fld" placeholder={book ? tr('Пара слов о книге') : series ? tr('Пара слов о сериале') : tr('Пара слов о фильме')} aria-label={tr('Рецензия')} value={review} maxLength={20000} onChange={(e) => words.set(e.target.value)} />
            {review.trim() && (
              <div className="chips wrap"><Chip on={spoiler} onClick={() => put({ spoiler: !spoiler })}>{tr('Есть спойлеры')}</Chip></div>
            )}
          </>
        )}
    </Sheet>
  );
}
