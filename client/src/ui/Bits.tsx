import type { ReactNode } from 'react';
import type { IconName } from '../icons-data.ts';
import { useNav, type Kind } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';
import { tr } from '../i18n.ts';

// Мелкие части, из которых собраны экраны.

export function Sec({ title, link, onClick }: { title: string; link?: string; onClick?: () => void }) {
  return (
    <div className="sec">
      <h2>{title}</h2>
      {link && <button className="lk" onClick={onClick}>{link}</button>}
    </div>
  );
}

// Заголовок вкладки с поиском справа
export function SearchHead({ title, kind }: { title: string; kind: Kind }) {
  const nav = useNav();
  return (
    <div className="row">
      <h1 className="grow">{title}</h1>
      <button className="ib" style={{ margin: '-4px -12px -4px 0' }} aria-label={kind === 'book' ? tr('Найти книгу') : tr('Найти фильм')} onClick={() => nav.push({ name: 'search', kind })}><Icon name="search" /></button>
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange, wrap = false, label }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; wrap?: boolean; label: string;
}) {
  return (
    <div className={`chips${wrap ? ' wrap' : ''}`} role="group" aria-label={label}>
      {options.map(([v, text]) => <Chip key={v} on={v === value} onClick={() => onChange(v)}>{text}</Chip>)}
    </div>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={() => (haptic.select(), onClick())}>
      <span>{children}</span>
    </button>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((v) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => (haptic.select(), onChange(v))}>{v}</button>
      ))}
    </div>
  );
}

// Ссылка наружу
export function Out({ href, children }: { href: string; children: ReactNode }) {
  return <a className="out" href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function LinkRow({ icon, text, note, onClick }: { icon: IconName; text: string; note?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icon name={icon} />
      <span className="grow">
        <span className="t16" style={{ display: 'block' }}>{text}</span>
        {note && <span className="note">{note}</span>}
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}
