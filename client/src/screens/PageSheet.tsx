import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num } from '../format.ts';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';
import { tr } from '../i18n.ts';

const digits = (s: string) => s.replace(/\D/g, '').slice(0, 4);

// «Я на странице»: число или ползунок. Дошёл до конца: сразу лист «Дочитал».
export function PageSheet({ workId, onClose, onFinish }: { workId: string; onClose: () => void; onFinish: () => void }) {
  const toast = useToast();
  const d = useLoad(() => api.work(workId), [workId]);
  const c = d.data;
  const r = c?.reading;
  const [page, setPage] = useState<string | null>(null);
  const [total, setTotal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!r || page != null) return;
    setPage(String(r.page));
    setTotal(r.pages ? String(r.pages) : '');
  }, [r, page]);

  const all = Number(total) || 0;
  const at = all ? Math.min(Number(page) || 0, all) : Number(page) || 0;
  const end = all > 0 && at === all;

  async function save() {
    if (!r) return;
    setSaving(true);
    const was = { status: r.status ?? ('want' as const), page: r.page };
    try {
      await api.setBook(workId, { status: 'in_progress', page: at, ...(all && all !== r.pages ? { pages: all } : {}) });
      haptic.ok();
      bump();
      if (end) return onFinish();
      onClose();
      toast({ text: tr('Страница {0}', num(at)), icon: 'check', action: { text: tr('Отменить'), onClick: () => void api.setBook(workId, was).then(bump, (e) => toast({ text: say(e, tr('Не получилось')) })) } });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, tr('Не сохранилось')) });
      setSaving(false);
    }
  }
  useChrome({ back: onClose, main: r ? { text: end ? tr('Дочитал') : tr('Сохранить'), onClick: save, progress: saving } : null });

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={tr('Сколько прочитано')}>
        {!c && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={2} />)}
        {c && page != null && total != null && (
          <>
            <div className="top">
              <Poster title={c.title} path={c.work.posterPath} author={c.work.directors?.join(', ') ?? ''} w={56} />
              <div className="col grow">
                <h2>{c.title}</h2>
                <span className="note">{c.work.directors?.join(', ')}</span>
              </div>
              <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
            </div>
            <label className="center">
              <span className="note">{tr('Я на странице')}</span>
              <input className="big" inputMode="numeric" value={page} onFocus={(e) => e.target.select()} onChange={(e) => setPage(digits(e.target.value))} />
            </label>
            {all > 0 && (
              <input
                type="range"
                className="slide"
                min={0}
                max={all}
                value={at}
                aria-label={tr('Страница')}
                style={{ '--w': `${(at / all) * 100}%` } as CSSProperties}
                onChange={(e) => setPage(e.target.value)}
              />
            )}
            <label className="row">
              <span className="grow note">{tr('Всего страниц в твоей книге')}</span>
              <input className="fld" style={{ width: 96, minHeight: 48, textAlign: 'center' }} inputMode="numeric" value={total} placeholder="?" onChange={(e) => setTotal(digits(e.target.value))} />
            </label>
          </>
        )}
      </section>
    </>
  );
}
