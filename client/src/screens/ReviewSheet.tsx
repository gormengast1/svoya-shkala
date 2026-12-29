import { useState } from 'react';
import { api, type HistoryItem, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { useDraft } from '../draft.ts';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Restored } from '../ui/Restored.tsx';
import { undoGone } from '../ui/undo.ts';
import { Chip } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { plain } from '../ui/ReviewText.tsx';
import { useNav } from '../nav.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';

// Рецензия отдельно от записи: написать позже, поправить, убрать.
// h — запись, к которой она относится; без записи заводим «смотрел, не помню когда».
export function ReviewSheet({ id, c, h, onClose }: { id: string; c: WorkCard; h?: HistoryItem; onClose: () => void }) {
  const nav = useNav();
  const toast = useToast();
  const old = h?.review ?? null;
  const d = useDraft(old ? `review.${h!.id}` : id, old ? plain(old) : '');
  const { text } = d;
  const form = useMiss();
  const [spoiler, setSpoiler] = useState(!!h?.spoiler);
  const [hidden, setHidden] = useState(!!h?.hidden);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      d.done();
      haptic.ok();
      toast({ text: done, action: undoGone(toast, r) });
      bump();
      onClose();
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не сохранилось')) });
      setBusy(false);
    }
  }
  const full = () => form.need('text', !!text.trim(), old ? tr('Рецензия пустая. Чтобы убрать её, нажми «Удалить рецензию»') : tr('Напиши хотя бы слово'));
  async function save() {
    const r = { body: text.trim(), spoiler };
    if (!h) {
      await api.createEntry({ workId: id, watchedOn: null, rating: null, rewatch: false, liked: false, inCinema: false, hidden, review: r, clientId: crypto.randomUUID() }, { title: c.title, poster: c.work.posterPath, kind: c.reading ? 'book' : c.work.kind === 'series' ? 'series' : 'film' });
      if (c.want) await api.setWant(id, false);
      return;
    }
    // сначала скрыть, потом сохранить: наоборот текст на миг увидели бы все
    if (hidden !== !!h.hidden) await api.patchEntry(h.id, { hidden });
    await api.setReview(h.id, r);
  }
  useChrome({ back: onClose, main: { text: tr('Сохранить рецензию'), progress: busy, onClick: () => void (full() && run(save, tr('Рецензия сохранена'))) } });

  return (
    <Sheet label={tr('Рецензия')} onClose={onClose}>
        <SheetHead title={tr('Рецензия')} note={c.title} onClose={onClose} />
        <Restored on={!!old && d.restored} onReset={d.reset} />
        <textarea className="fld" rows={7} autoFocus placeholder={c.reading ? tr('Пара слов о книге') : c.work.kind === 'series' ? tr('Пара слов о сериале') : tr('Пара слов о фильме')} aria-label={tr('Рецензия')} value={text} maxLength={20000} onChange={(e) => (form.ok(), d.set(e.target.value))} {...form.bind('text')} />
        <Miss of={form} at="text" />
        <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
          <Chip on={spoiler} onClick={() => setSpoiler(!spoiler)}>{tr('Есть спойлеры')}</Chip>
          <Chip on={hidden} onClick={() => setHidden(!hidden)}><Icon name="lock" size={16} />{tr('Только я')}</Chip>
        </div>
        {old && !api.demo && <button className="link" disabled={busy} onClick={() => (onClose(), nav.push({ name: 'picture', of: { kind: 'review', title: c.title, by: c.work.directors ?? [], year: c.work.year, poster: c.work.posterPath, rating: h!.rating ?? c.my.rating, body: old, spoiler: !!h!.spoiler } }))}>{tr('Картинка для истории')}</button>}
        {old && <button className="link" disabled={busy} onClick={() => void run(() => api.dropReview(h!.id), tr('Рецензия удалена'))}>{tr('Удалить рецензию')}</button>}
    </Sheet>
  );
}
