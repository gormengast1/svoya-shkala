import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n.ts';
import { Icon } from './Icon.tsx';

// Лист снизу. Пока он открыт, всё под ним не нажать и не прочесть диктором, фокус внутри,
// а после закрытия возвращается туда, откуда лист открыли. Escape — это «Назад» (chrome.tsx).
// clear — без затемнения: под листом видно, что меняется.
// Рисуется прямо в «сцене»: внутри прокрутки экрана он ломается.
export function Sheet({ label, onClose, clear = false, children }: { label: string; clear?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  useLayoutEffect(() => {
    const el = box.current!;
    const off = [...el.parentElement!.children].filter((x) => x !== el && !x.matches('.sheet-back, .toast, .fb-back') && !x.hasAttribute('inert'));
    for (const x of off) x.setAttribute('inert', '');
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      for (const x of off) x.removeAttribute('inert');
      // поле не трогаем: на телефоне выскочит клавиатура
      if (from?.isConnected && !from.matches('input, textarea')) from.focus({ preventScroll: true });
    };
  }, [from]);
  return createPortal(
    <>
      <div className={`sheet-back${clear ? ' clear' : ''}`} onClick={onClose} />
      <section ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>{children}</section>
    </>,
    document.querySelector('.stage')!,
  );
}

export function SheetHead({ title, note, onClose }: { title: string; note?: string; onClose: () => void }) {
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div className="col grow"><h2>{title}</h2>{note && <span className="note">{note}</span>}</div>
      <button className="ib edge" style={{ marginTop: -8 }} aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
    </div>
  );
}
