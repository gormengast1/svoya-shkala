import { createContext, useContext } from 'react';
import type { Pic } from './pictures.ts';
import type { BookYear, Me, Recap, SeriesShelf, Shelf, TimedFilm } from './api/index.ts';

export type Kind = 'film' | 'series' | 'book';
export type Tab = 'home' | 'books' | 'people' | 'profile';
export type Route =
  | { name: 'film'; id: string } // и сериал: карточка сама видит, что это
  | { name: 'diary'; view?: 'days' }
  | { name: 'shows'; status: SeriesShelf } // полка сериалов целиком
  | { name: 'book'; id: string }
  | { name: 'reader'; id: string; file?: File } // file — только что выбранный
  | { name: 'library'; shelf?: Shelf }
  | { name: 'own'; title: string } // добавить книгу, которой нигде нет
  | { name: 'search'; kind: Kind; into?: 'want' | 'in_progress'; q?: string } // into — сразу на полку, q — уже написано
  | { name: 'author'; who: string } // книги автора
  | { name: 'bookStats' }
  | { name: 'want'; short?: boolean }
  | { name: 'cinema' } // что сегодня в кинотеатрах
  | { name: 'sessions'; id: string }
  | { name: 'hot' } // книги из рейтингов
  | { name: 'time' }
  | { name: 'chance'; films: TimedFilm[]; blind: boolean } // случайный из отобранных
  | { name: 'quiz' }
  | { name: 'notes' } // цитаты и заметки
  | { name: 'size'; size: number } // книга по объёму
  | { name: 'shelfAdd'; id: string; title: string }
  | { name: 'pair'; code?: string } // вдвоём; с кодом — по ссылке
  | { name: 'splice'; code: string }
  | { name: 'spliceNew' }
  | { name: 'event'; id: string }
  | { name: 'eventForm'; id?: string; club?: string } // показ: новый или правка
  | { name: 'club'; id: string }
  | { name: 'pollForm'; id: string } // голосование в клубе
  | { name: 'dateForm' } // анкета в знакомства
  | { name: 'matches' }
  | { name: 'star'; id: number } // актёр, режиссёр
  | { name: 'feed' }
  | { name: 'people' }
  | { name: 'person'; handle: string }
  | { name: 'personFilms'; handle: string; who: string }
  | { name: 'personReviews'; handle: string; who: string }
  | { name: 'follows'; handle: string; side: 'followers' | 'following' }
  | { name: 'lists'; handle?: string; who?: string } // без handle — мои
  | { name: 'list'; id: string }
  | { name: 'listAdd'; id: string; title: string }
  | { name: 'review'; id: string }
  | { name: 'notices' }
  | { name: 'open' } // открыть и настроить свой профиль
  | { name: 'settings' }
  | { name: 'trash' } // недавно удалённое
  | { name: 'recap'; year: number }
  | { name: 'yearFilms'; title: string; items: Recap['works'][string][] }
  | { name: 'yearBooks'; title: string; items: BookYear['books'] }
  | { name: 'picture'; of: Pic }
  | { name: 'import' }
  | { name: 'films'; rating?: number; liked?: boolean; again?: boolean; country?: string }
  | { name: 'countries' }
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
export function routeFromStart(p: string | null): { tab?: Tab; bag?: Record<string, string>; route?: Route } {
  if (!p) return {};
  if (p.startsWith('import')) return { tab: 'profile', route: { name: 'import' } };
  if (p === 'scale') return { tab: 'profile' };
  if (p === 'want') return { tab: 'home', route: { name: 'want' } };
  if (p === 'time') return { tab: 'home', route: { name: 'time' } };
  if (p === 'cinema') return { tab: 'home', route: { name: 'cinema' } };
  if (p === 'hot') return { tab: 'books', route: { name: 'hot' } };
  if (p === 'people') return { tab: 'people' };
  if (p === 'quiz') return { tab: 'people', route: { name: 'quiz' } };
  if (p === 'events' || p === 'dating') return { tab: 'people', bag: { part: p } };
  const splice = /^splice_([\w-]{22})$/.exec(p);
  if (splice) return { tab: 'people', bag: { part: 'play' }, route: { name: 'splice', code: splice[1]! } };
  const meet = /^(event|club)_([\da-f-]{36})$/.exec(p);
  if (meet) return { tab: 'people', bag: { part: meet[1] === 'club' ? 'clubs' : 'events' }, route: { name: meet[1] as 'event' | 'club', id: meet[2]! } };
  if (p === 'books') return { tab: 'books' };
  if (p === 'diary') return { tab: 'profile', route: { name: 'diary' } };
  const recap = /^recap_?(\d{4})?$/.exec(p);
  if (recap) return { tab: 'profile', route: { name: 'recap', year: Number(recap[1] ?? new Date().getFullYear()) } };
  const pair = /^pair_([\w-]{22})$/.exec(p);
  if (pair) return { tab: 'people', route: { name: 'pair', code: pair[1]! } };
  const person = /^u_([a-z][a-z0-9_]{2,19})$/.exec(p);
  if (person) return { tab: 'people', route: { name: 'person', handle: person[1]! } };
  const list = /^l_([\da-f-]{36})$/.exec(p);
  if (list) return { route: { name: 'list', id: list[1]! } };
  if (p === 'notices') return { tab: 'people', route: { name: 'notices' } };
  const film = /^film_([\w-]{1,36})$/.exec(p);
  if (film) return { route: { name: 'film', id: film[1]! } };
  const book = /^book_([\da-f-]{36})$/.exec(p);
  if (book) return { tab: 'books', route: { name: 'book', id: book[1]! } };
  return {};
}
