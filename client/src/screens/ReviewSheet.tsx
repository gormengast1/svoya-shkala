import { useState } from 'react';
import { api, type HistoryItem, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chip } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { plain } from '../ui/ReviewText.tsx';
import { useNav } from '../nav.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';
import { draft } from './LogSheet.tsx';

// Рецензия отдельно от записи: написать позже, поправить, убрать.
// h — запись, к которой она относится; без записи заводим «смотрел, не помню когда».
export function ReviewSheet({ id, c, h, onClose }: { id: string; c: WorkCard; h?: HistoryItem; onClose: () => void }) {
  const nav = useNav();
  const toast = useToast();
  const old = h?.review ?? null;
  const [text, setText] = useState(() => (old ? plain(old) : draft.get(id)));
  const [spoiler, setSpoiler] = useState(!!h?.spoiler);
  const [hidden, setHidden] = useState(!!h?.hidden);
  const [busy, setBusy] = useState(false);
  const write = (t: string) => (old || draft.set(id, t), setText(t));

  async function run(fn: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (!old) draft.set(id, '');
      haptic.ok();
      toast({ text: done });
      bump();
      onClose();
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, tr('Не сохранилось')) });
      setBusy(false);
    }
  }
  async function save() {
    const r = { body: text.trim(), spoiler };
    if (!h) {
      await api.createEntry({ workId: id, watchedOn: null, rating: null, rewatch: false, liked: false, inCinema: false, hidden, review: r, clientId: crypto.randomUUID() }, { title: c.title, poster: c.work.posterPath, kind: c.reading ? 'book' : 'film' });
      if (c.want) await api.setWant(id, false);
      return;
    }
    // сначала скрыть, потом сохранить: наоборот текст на миг увидели бы все
    if (hidden !== !!h.hidden) await api.patchEntry(h.id, { hidden });
    await api.setReview(h.id, r);
  }
  useChrome({ back: onClose, main: { text: tr('Сохранить'), disabled: !text.trim(), progress: busy, onClick: () => void run(save, tr('Рецензия сохранена')) } });

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={tr('Рецензия')}>
        <div className="row">
          <div className="col grow"><h2>{tr('Рецензия')}</h2><span className="note">{c.title}</span></div>
          <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <textarea className="fld" rows={7} autoFocus placeholder={c.reading ? tr('Пара слов о книге') : tr('Пара слов о фильме')} aria-label={tr('Рецензия')} value={text} maxLength={20000} onChange={(e) => write(e.target.value)} />
        <div className="chips wrap" role="group" aria-label={tr('Отметки')}>
          <Chip on={spoiler} onClick={() => setSpoiler(!spoiler)}>{tr('Есть спойлеры')}</Chip>
          <Chip on={hidden} onClick={() => setHidden(!hidden)}><Icon name="lock" size={16} />{tr('Только я')}</Chip>
        </div>
        {old && !api.demo && <button className="link" disabled={busy} onClick={() => (onClose(), nav.push({ name: 'picture', of: { kind: 'review', title: c.title, by: c.work.directors ?? [], year: c.work.year, poster: c.work.posterPath, rating: h!.rating ?? c.my.rating, body: old, spoiler: !!h!.spoiler } }))}>{tr('Картинка для истории')}</button>}
        {old && <button className="link" disabled={busy} onClick={() => void run(() => api.dropReview(h!.id), tr('Рецензия удалена'))}>{tr('Удалить рецензию')}</button>}
      </section>
    </>
  );
}
