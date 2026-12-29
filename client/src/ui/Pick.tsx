import { useState } from 'react';
import { useChrome } from '../chrome.tsx';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';
import { Sheet, SheetHead } from './Sheet.tsx';

// Выбор одного из списка. Не <select>: его окно рисует система, и в тёмном приложении оно белое.
export function Pick({ label, value, options, onChange, on = false }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; on?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`chip${on ? ' on' : ''}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${options.find(([v]) => v === value)?.[1]}`} onClick={() => (haptic.select(), setOpen(true))}>
        <span>
          {options.find(([v]) => v === value)?.[1]}
          <span style={{ transform: 'rotate(90deg)' }}><Icon name="chevron" size={16} /></span>
        </span>
      </button>
      {open && <PickSheet label={label} value={value} options={options} onClose={() => setOpen(false)} onChange={(v) => (haptic.select(), setOpen(false), onChange(v))} />}
    </>
  );
}

function PickSheet({ label, value, options, onChange, onClose }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; onClose: () => void }) {
  useChrome({ back: onClose });
  return (
    <Sheet label={label} onClose={onClose}>
        <SheetHead title={label} onClose={onClose} />
        <div className="list">
          {options.map(([v, text]) => (
            <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
              <span className="grow t16">{text}</span>
              {v === value && <Icon name="check" />}
            </button>
          ))}
        </div>
    </Sheet>
  );
}
