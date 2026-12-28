import { createContext, useContext } from 'react';
import type { Me, Recap, Shelf } from './api/index.ts';

export type Kind = 'film' | 'book';
export type Tab = 'home' | 'diary' | 'books' | 'profile';
export type Route =
  | { name: 'film'; id: string }
  | { name: 'book'; id: string }
  | { name: 'reader'; id: string; file?: File } // file — только что выбранный
  | { name: 'library'; shelf?: Shelf }
  | { name: 'own'; title: string } // добавить книгу, которой нигде нет
  | { name: 'search'; kind: Kind }
  | { name: 'want'; short?: boolean }
  | { name: 'time' }
  | { name: 'settings' }
  | { name: 'recap'; year: number }
  | { name: 'yearFilms'; title: string; items: Recap['works'][string][] }
  | { name: 'yearPicture'; recap: Recap }
  | { name: 'import' }
  | { name: 'films'; rating?: number; liked?: boolean; again?: boolean }
  | { name: 'reviews' }
  | { name: 'quick'; kind?: Kind }; // «+»: поиск сразу в режиме записи

export interface Nav {
  tab: Tab;
  setTab(t: Tab): void;
  push(r: Route): void;
  pop(): void;
  // «Записать»: лист снизу поверх текущего экрана
  log(workId: string): void;
  // «Я на странице»: лист для книги
  page(workId: string): void;
  // «+»: поиск сразу в режиме записи
  quickLog(): void;
}

export const NavCtx = createContext<Nav>(null as unknown as Nav);
export const useNav = () => useContext(NavCtx);

export const MeCtx = createContext<Me | null>(null);

// Карточка по виду работы: в дневнике и рецензиях фильмы и книги вместе
export const cardOf = (w: { kind?: string }, id: string): Route => ({ name: w.kind === 'book' ? 'book' : 'film', id });

// startapp из ссылки или кнопки бота → куда открыть
export function routeFromStart(p: string | null): { tab?: Tab; route?: Route } {
  if (!p) return {};
  if (p.startsWith('import')) return { tab: 'profile', route: { name: 'import' } };
  if (p === 'scale') return { tab: 'profile' };
  if (p === 'want') return { tab: 'home', route: { name: 'want' } };
  if (p === 'time') return { tab: 'home', route: { name: 'time' } };
  if (p === 'books') return { tab: 'books' };
  if (p === 'diary') return { tab: 'diary' };
  const recap = /^recap_?(\d{4})?$/.exec(p);
  if (recap) return { tab: 'profile', route: { name: 'recap', year: Number(recap[1] ?? new Date().getFullYear()) } };
  const film = /^film_([\w-]{1,36})$/.exec(p);
  if (film) return { route: { name: 'film', id: film[1]! } };
  return {};
}
