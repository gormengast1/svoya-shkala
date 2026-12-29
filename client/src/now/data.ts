import { ahead, cinemaDay, minutesOf, type Session } from '@domain/cinema.ts';
import { api, type AfishaDay, type AfishaFilm } from '../api/index.ts';
import { num, plural } from '../format.ts';
import { lang, tr } from '../i18n.ts';

// Одно расписание на вкладку, список, сеансы и карточку фильма
const KEEP = 10 * 60_000;
let last: { at: number; p: Promise<AfishaDay> } | null = null;
export function loadAfisha(age = 0): Promise<AfishaDay> {
  if (last && Date.now() - last.at < age) return last.p;
  const p = api.afisha();
  last = { at: Date.now(), p };
  p.then((a) => a.updating && (last = null), () => (last = null)); // недособранное не запоминаем
  return p;
}
export const forCard = () => loadAfisha(KEEP);

// Из памяти телефона может прийти вчерашнее: сегодняшним его не показываем
export const isToday = (a: AfishaDay | null) => !!a && a.day === cinemaDay();
export const nameOf = (f: AfishaFilm) => (lang === 'en' && f.original ? f.original : f.title);
export const sessionsOf = (f: AfishaFilm, place?: number): Session[] =>
  ahead(f.places.filter((p) => !place || p.id === place).flatMap((p) => p.sessions)).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
export const showings = (n: number) => `${num(n)} ${plural(n, 'сеанс', 'сеанса', 'сеансов')}`;
export const sum = (n: number) => tr('{0} сум', num(n));
export const cheapest = (s: Session[]) => {
  const all = s.flatMap((x) => x.price ?? []);
  return all.length ? Math.min(...all) : null;
};
