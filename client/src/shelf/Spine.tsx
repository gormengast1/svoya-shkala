import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { MyBook } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { coloursOf, hash, inkOn, piles, standing, TEXT_FROM } from './spine.ts';

const paint = (b: MyBook) => {
  const [a, c] = coloursOf(b);
  return { '--s1': `#${a}`, '--s2': `#${c}`, '--si': `#${inkOn(a)}` };
};
const by = (b: MyBook) => b.directors?.join(', ') ?? '';

// Корешок. Нажал — книга выдвигается, а под полкой видно, что это за книга
function Spine({ b, on, text = true, style, onPick }: { b: MyBook; on: boolean; text?: boolean; style: Record<string, string | number>; onPick: () => void }) {
  return (
    <button className="spine" data-look={hash(b.title) % 4} aria-pressed={on} aria-label={[b.title, by(b)].filter(Boolean).join(', ')} style={{ ...paint(b), ...style } as CSSProperties} onClick={() => (haptic.select(), onPick())}>
      {text && <span lang={titleLang}><u>{b.title}</u></span>}
    </button>
  );
}

function Picked({ b, note, children }: { b: MyBook; note?: string; children?: ReactNode }) {
  const nav = useNav();
  return (
    <div className="picked" aria-live="polite">
        <button className="row" onClick={() => nav.push({ name: 'book', id: b.id })}>
          <Poster title={b.title} path={b.poster} author={by(b)} w={40} />
          <span className="col grow" style={{ gap: 0 }}>
            <b className="t16 two" lang={titleLang}>{b.title}</b>
            {by(b) && <span className="note ell">{by(b)}</span>}
            {note && <span className="note ell">{note}</span>}
          </span>
          {!children && <Icon name="chevron" size={16} />}
        </button>
        {children}
    </div>
  );
}

// Полка: корешки стоят, листается вбок
export function Standing({ books, note, action }: { books: MyBook[]; note: (b: MyBook) => string; action?: (b: MyBook) => ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const on = books.find((b) => b.id === id) ?? books[0]!;
  const row = useRef<HTMLDivElement>(null);
  const first = books[0]!.id;
  useEffect(() => {
    row.current!.scrollLeft = 0; // первой встала другая книга: показываем её
  }, [first]);
  return (
    <>
      <div ref={row} className="stand" role="group" aria-label={tr('Корешки')}>
        {books.map((b) => <Spine key={b.id} b={b} on={b === on} onPick={() => setId(b.id)} style={{ width: standing(b.pages), height: 140 + (hash(b.title) % 5) * 7 + (b === on ? 12 : 0) }} />)}
      </div>
      <Picked b={on} note={note(on)}>{action?.(on)}</Picked>
    </>
  );
}

// Стопки: первая прочитанная книга внизу
export function Lying({ books, note, side }: { books: MyBook[]; note: (b: MyBook) => string; side: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const on = books.find((b) => b.id === id) ?? books.at(-1)!;
  const cols = piles(books);
  return (
    <>
      <div className="lie" data-n={cols.length} role="group" aria-label={tr('Корешки')}>
        {cols.map((c, i) => (
          <div key={i}>
            {c.map(({ b, h }) => {
              const x = hash(b.title);
              return <Spine key={b.id} b={b} on={b === on} text={h >= TEXT_FROM} onPick={() => setId(b.id)} style={{ height: h, width: `${84 + (x % 6) * 2}%`, marginLeft: `${(x >> 4) % 5}%` }} />;
            })}
          </div>
        ))}
        {cols.length === 1 && side}
      </div>
      <Picked b={on} note={note(on)} />
    </>
  );
}
