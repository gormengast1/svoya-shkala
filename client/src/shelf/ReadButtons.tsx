import type { ReactNode } from 'react';
import { span } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { clock, minutesOf, timer, useTimer } from './timer.ts';

// Отметить страницу или засечь время. Остановил — открывается лист с минутами
export function ReadButtons({ id, children }: { id: string; children?: ReactNode }) {
  const nav = useNav();
  const { run, ms } = useTimer(id);
  const start = () => (haptic.select(), timer.start(id));
  const stop = () => (timer.pause(id), nav.page(id));
  return (
    <div className="btns">
      {run?.from != null ? (
        <>
          <button className="btn btn-main tick" onClick={stop}>{tr('Стоп')}{' · '}{clock(ms)}</button>
          <button className="btn" onClick={() => (haptic.select(), timer.pause(id))}>{tr('Пауза')}</button>
        </>
      ) : (
        <>
          <button className="btn btn-main" onClick={() => nav.page(id)}>{tr('Отметить')}{run && ` · ${span(minutesOf(ms))}`}</button>
          <button className="btn" onClick={start}>{run ? tr('Продолжить') : tr('Засечь время')}</button>
        </>
      )}
      {children}
    </div>
  );
}
