import type { ReactNode } from 'react';
import { minutesLeft } from '@domain/books.ts';
import type { MyBook } from '../api/index.ts';
import { num, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { Poster } from './Poster.tsx';

type Place = { page: number; pages: number | null };

export function Progress({ b }: { b: Place }) {
  if (!b.pages) return null;
  return <span className="pb" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((b.page / b.pages) * 100))}%` }} /></span>;
}

// «с. 120 из 440 · 27% · ещё около 10 ч 40 мин»
export function PageLine({ b, time = false }: { b: Place; time?: boolean }) {
  if (!b.pages) return <span className="note">{b.page ? `с. ${num(b.page)}` : 'Ещё не начал'}</span>;
  return (
    <span className="note">
      с. {num(b.page)} из {num(b.pages)} · {Math.round((b.page / b.pages) * 100)}%
      {time && b.page < b.pages && <> · ещё около {span(minutesLeft(b.page, b.pages))}</>}
    </span>
  );
}

export function BookTile({ b, children }: { b: Pick<MyBook, 'id' | 'title' | 'poster' | 'directors'>; children?: ReactNode }) {
  const nav = useNav();
  return (
    <button type="button" className="tile" onClick={() => nav.push({ name: 'book', id: b.id })}>
      <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} big />
      <b lang="ru">{b.title}</b>
      {children}
    </button>
  );
}
