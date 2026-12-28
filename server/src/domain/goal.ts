// Цель на год по книгам. Без базы и сети: клиент считает так же.

export const GOAL_MAX = 500;
const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export interface Goal {
  year: number;
  books: number; // сколько хочешь прочитать
  done: number; // сколько прочитал в этом году
  before: number; // сколько из них было до того, как поставил цель
  since: string; // когда поставил
}

export type Pace =
  | { kind: 'soon' } // год ещё не начался
  | { kind: 'reached' }
  | { kind: 'even' | 'ahead' | 'behind'; by: number; left: number; everyDays: number }; // раз в сколько дней нужна книга

// С середины декабря, если цели на этот год нет, предлагаем следующий: за две недели догонять нечего
export const goalYear = (today: string) => Number(today.slice(0, 4)) + (today.slice(5) >= '12-15' ? 1 : 0);

// Отставание считаем со дня, когда цель поставлена: поставил в июле, за полгода не ругаем
export function goalPace(g: Goal, today: string): Pace {
  if (g.done >= g.books) return { kind: 'reached' };
  if (today < `${g.year}-01-01`) return { kind: 'soon' };
  const start = Math.max(at(`${g.year}-01-01`), at(g.since));
  const end = at(`${g.year}-12-31`) + DAY;
  const now = Math.min(at(today), end);
  const plan = g.before + ((g.books - g.before) * (now - start)) / (end - start);
  const by = Math.trunc(g.done - plan);
  const left = g.books - g.done;
  return { kind: by > 0 ? 'ahead' : by < 0 ? 'behind' : 'even', by: Math.abs(by), left, everyDays: Math.max(1, Math.floor((end - now) / DAY / left)) };
}
