import { useLayoutEffect, useRef, type ReactNode } from 'react';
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

// Заголовок со стрелками: год или месяц
export function Turn({ title, prev, next, onPrev, onNext, ruled = false }: { title: string; ruled?: boolean; prev: string; next: string; onPrev: (() => void) | null; onNext: (() => void) | null }) {
  const step = (go: () => void) => () => (haptic.select(), go());
  return (
    <div className={`sec${ruled ? ' ruled' : ''}`}>
      <h2 aria-live="polite">{title}</h2>
      {(onPrev || onNext) && (
        <>
          <button className="ib" aria-label={prev} disabled={!onPrev} onClick={onPrev ? step(onPrev) : undefined}><Icon name="prev" /></button>
          <button className="ib" style={{ marginRight: -12 }} aria-label={next} disabled={!onNext} onClick={onNext ? step(onNext) : undefined}><Icon name="chevron" /></button>
        </>
      )}
    </div>
  );
}

// Верх вкладки: сразу поиск. Название вкладки уже написано в нижней панели,
// второй раз крупно его не пишем, оно остаётся только для экранного диктора.
export function SearchHead({ title, kind }: { title: string; kind: Kind }) {
  const nav = useNav();
  return (
    <>
      <h1 className="sr">{title}</h1>
      <button type="button" className="fld find" onClick={() => nav.push({ name: 'search', kind })}>
        <Icon name="search" size={20} />{kind === 'book' ? tr('Найти книгу') : kind === 'series' ? tr('Найти сериал') : tr('Найти фильм')}
      </button>
    </>
  );
}

export function Chips<T extends string>({ value, options, onChange, wrap = false, label }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; wrap?: boolean; label: string;
}) {
  // открыли сразу на дальнем разделе: он не должен прятаться за краем
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = row.current!;
    const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on && on.offsetLeft + on.offsetWidth > el.offsetLeft + el.clientWidth) el.scrollLeft = on.offsetLeft - el.offsetLeft - 48;
  }, []);
  return (
    <div ref={row} className={`chips${wrap ? ' wrap' : ''}`} role="group" aria-label={label}>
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
export function Out({ href, own, children }: { href: string; own?: boolean; children: ReactNode }) {
  return <a className={own ? 'out own' : 'out'} href={href} target="_blank" rel="noreferrer">{children}</a>;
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
