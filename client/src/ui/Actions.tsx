import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useChrome } from '../chrome.tsx';
import type { IconName } from '../icons-data.ts';
import { tr } from '../i18n.ts';
import { Icon } from './Icon.tsx';

export interface Action { text: string; icon?: IconName; onClick: () => void }

// Лист с действиями снизу
export function Actions({ title, items, onClose, children }: { title: string; items: Action[]; onClose: () => void; children?: ReactNode }) {
  useChrome({ back: onClose });
  return createPortal(
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row">
          <h2 className="grow">{title}</h2>
          <button className="ib edge" autoFocus aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
        <div className="list">
          {items.map((a) => (
            <button key={a.text} onClick={a.onClick}>
              {a.icon && <Icon name={a.icon} />}
              <span className="grow t16">{a.text}</span>
            </button>
          ))}
        </div>
      </section>
    </>,
    document.querySelector('.stage')!,
  );
}
