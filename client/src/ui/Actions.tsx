import { type ReactNode } from 'react';
import { useChrome } from '../chrome.tsx';
import type { IconName } from '../icons-data.ts';
import { Icon } from './Icon.tsx';
import { Sheet, SheetHead } from './Sheet.tsx';

export interface Action { text: string; icon?: IconName; onClick: () => void }

// Лист с действиями снизу
export function Actions({ title, items, onClose, children }: { title: string; items: Action[]; onClose: () => void; children?: ReactNode }) {
  useChrome({ back: onClose });
  return (
    <Sheet label={title} onClose={onClose}>
      <SheetHead title={title} onClose={onClose} />
      {children}
      <div className="list">
        {items.map((a) => (
          <button key={a.text} onClick={a.onClick}>
            {a.icon && <Icon name={a.icon} />}
            <span className="grow t16">{a.text}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
