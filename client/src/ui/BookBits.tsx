import type { ReactNode } from 'react';
import { minutesLeft } from '@domain/books.ts';
import type { MyBook } from '../api/index.ts';
import { num, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { Poster } from './Poster.tsx';
import { titleLang, tr } from '../i18n.ts';

type Place = { page: number; pages: number | null };

export function Progress({ b }: { b: Place }) {
  if (!b.pages) return null;
  return <span className="pb" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((b.page / b.pages) * 100))}%` }} /></span>;
}

// «с. 120 из 440 · 27% · ещё около 10 ч 40 мин»
export function PageLine({ b, time = false, speed }: { b: Place; time?: boolean; speed?: number | null }) {
  if (!b.pages) return <span className="note">{b.page ? tr('с. {0}', num(b.page)) : tr('Ещё не начал')}</span>;
  return (
    <span className="note">
      {tr('с. {0} из {1} · {2}%', num(b.page), num(b.pages), Math.round((b.page / b.pages) * 100))}
      {time && b.page < b.pages && <>{' '}{tr('· ещё около {0}', span(minutesLeft(b.page, b.pages, speed)))}</>}
    </span>
  );
}

export function BookTile({ b, children }: { b: Pick<MyBook, 'id' | 'title' | 'poster' | 'directors'>; children?: ReactNode }) {
  const nav = useNav();
  return (
    <button type="button" className="tile" onClick={() => nav.push({ name: 'book', id: b.id })}>
      <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} big />
      <b lang={titleLang}>{b.title}</b>
      {children}
    </button>
  );
}
