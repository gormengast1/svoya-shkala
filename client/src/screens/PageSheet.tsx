import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num } from '../format.ts';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { Seg } from '../ui/Bits.tsx';
import { elapsed, minutesOf, MOST, paused, timer } from '../shelf/timer.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';
import { tr } from '../i18n.ts';

type Unit = 'page' | 'percent';
const UNIT = 'kk.unit';
const UNITS = [tr('Страницы'), tr('Проценты')] as const;
const share = (page: number, all: number) => Math.round((page / all) * 100);
const digits = (s: string) => s.replace(/\D/g, '').slice(0, 4);

// «Я на странице»: число или ползунок. Дошёл до конца: сразу лист «Дочитал».
export function PageSheet({ workId, onClose, onFinish }: { workId: string; onClose: () => void; onFinish: () => void }) {
  const toast = useToast();
  const d = useLoad(() => api.work(workId), [workId]);
  const c = d.data;
  const r = c?.reading;
  const [page, setPage] = useState<string | null>(null);
  const [total, setTotal] = useState<string | null>(null);
  const [unit, setUnit] = useState<Unit>(() => (localStorage.getItem(UNIT) === 'percent' ? 'percent' : 'page'));
  const [percent, setPercent] = useState('');
  const run = timer.of(workId);
  const [minutes, setMinutes] = useState(() => (run ? String(minutesOf(elapsed(run, Date.now()))) : ''));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!r || page != null) return;
    setPage(String(r.page));
    setTotal(r.pages ? String(r.pages) : '');
    if (r.pages) setPercent(String(share(r.page, r.pages)));
  }, [r, page]);

  const all = Number(total) || 0;
  const at = all ? Math.min(Number(page) || 0, all) : Number(page) || 0;
  const end = all > 0 && at === all;
  const inPercent = unit === 'percent' && all > 0;
  const go = (n: number) => (setPage(String(n)), all && setPercent(String(share(n, all))));
  function turn(u: Unit) {
    setUnit(u);
    setPercent(all ? String(share(at, all)) : '');
    localStorage.setItem(UNIT, u);
  }
  // процент грубее страницы: пока его не меняли, страница остаётся точной
  function type(text: string) {
    const p = digits(text).slice(0, 3);
    setPercent(p);
    setPage(String(Math.round((Math.min(100, Number(p) || 0) * all) / 100)));
  }

  async function save() {
    if (!r) return;
    setSaving(true);
    const was = { status: r.status ?? ('want' as const), page: r.page };
    try {
      await api.setBook(workId, { status: 'in_progress', page: at, ...(all && all !== r.pages ? { pages: all } : {}), ...(run && Number(minutes) > 0 ? { minutes: Math.min(MOST, Number(minutes)) } : {}) });
      if (at > r.page) timer.drop(workId); // не сдвинулся — время ждёт дальше
      haptic.ok();
      bump();
      if (end) return onFinish();
      onClose();
      toast({ text: tr('Страница {0}', num(at)), icon: 'check', action: { text: tr('Отменить'), onClick: () => void api.setBook(workId, was).then(() => (run && timer.set(workId, paused(run, Date.now())), bump()), (e) => toast({ bad: true, text: say(e, tr('Не получилось')) })) } });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не сохранилось')) });
      setSaving(false);
    }
  }
  useChrome({ back: onClose, main: r ? { text: end ? tr('Дочитал') : tr('Сохранить страницу'), onClick: save, progress: saving } : null });

  return (
    <Sheet label={tr('Сколько прочитано')} onClose={onClose}>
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
            {all > 0 && <Seg label={tr('В чём считать')} value={UNITS[inPercent ? 1 : 0]} options={UNITS} onChange={(u) => turn(u === UNITS[1] ? 'percent' : 'page')} />}
            <label className="center">
              <span className="note">{inPercent ? tr('Прочитано, %') : tr('Я на странице')}</span>
              {inPercent
                ? <input className="big" inputMode="numeric" value={percent} onFocus={(e) => e.target.select()} onChange={(e) => type(e.target.value)} />
                : <input className="big" inputMode="numeric" value={page} onFocus={(e) => e.target.select()} onChange={(e) => setPage(digits(e.target.value))} />}
              {all > 0 && <span className="note under">{inPercent ? tr('с. {0} из {1}', num(at), num(all)) : `${share(at, all)}%`}</span>}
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
                onChange={(e) => go(Number(e.target.value))}
              />
            )}
            {run && (
              <label className="row">
                <span className="grow note">{tr('Сколько минут читал')}</span>
                <input className="fld" style={{ width: 96, minHeight: 48, textAlign: 'center' }} inputMode="numeric" value={minutes} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => setMinutes(digits(e.target.value).slice(0, 3))} />
              </label>
            )}
            <label className="row">
              <span className="grow note">{tr('Всего страниц в твоей книге')}</span>
              <input className="fld" style={{ width: 96, minHeight: 48, textAlign: 'center' }} inputMode="numeric" value={total} placeholder="?" onChange={(e) => setTotal(digits(e.target.value))} />
            </label>
          </>
        )}
    </Sheet>
  );
}
