import { createContext, useContext } from 'react';

export type Tab = 'home' | 'search' | 'diary' | 'profile';
export type Route =
  | { name: 'film'; id: string }
  | { name: 'want' }
  | { name: 'recap'; year: number }
  | { name: 'import' }
  | { name: 'quick' }; // «+»: поиск сразу в режиме записи

export interface Nav {
  tab: Tab;
  setTab(t: Tab): void;
  push(r: Route): void;
  pop(): void;
  // «Записать»: лист снизу поверх текущего экрана
  log(workId: string, rating?: number | null): void;
  // «+»: поиск сразу в режиме записи
  quickLog(): void;
}

export const NavCtx = createContext<Nav>(null as unknown as Nav);
export const useNav = () => useContext(NavCtx);

// Экраны под верхним не размонтируются: «Назад» возвращает на то же место прокрутки.
// Верхний ли экран сейчас, нужно тем, кто красит шапку Telegram.
export const ActiveCtx = createContext(true);
export const useActive = () => useContext(ActiveCtx);

// startapp из ссылки или кнопки бота → куда открыть
export function routeFromStart(p: string | null): { tab?: Tab; route?: Route } {
  if (!p) return {};
  if (p === 'import') return { tab: 'profile', route: { name: 'import' } };
  if (p === 'want') return { tab: 'profile', route: { name: 'want' } };
  if (p === 'diary') return { tab: 'diary' };
  const recap = /^recap_?(\d{4})?$/.exec(p);
  if (recap) return { tab: 'profile', route: { name: 'recap', year: Number(recap[1] ?? new Date().getFullYear()) } };
  const film = /^film_([0-9a-f-]{36})$/.exec(p);
  if (film) return { route: { name: 'film', id: film[1]! } };
  return {};
}
