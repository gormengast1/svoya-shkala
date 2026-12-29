import { wordsOf } from '../../../server/src/domain/books.ts';
import { sizeOf, SIZES } from '../../../server/src/domain/bookSize.ts';
import type { Felt } from '../../../server/src/domain/felt.ts';
import type { MyBook } from '../api/index.ts';
import { daysBetween } from '../format.ts';

// Статистика чтения: счёт без экрана. Год '' — за всё время.

export interface Stats {
  books: number;
  pages: number;
  unknown: number; // без числа страниц: в сумму страниц не вошли
  bars: { key: string; n: number }[]; // месяцы года или годы
  ratings: number[]; // от 0,5 до 5
  felt: [Felt, number][];
  told: number; // о скольких книгах сказал слово
  sizes: number[];
  authors: [string, number][];
  days: number | null; // за сколько дней обычно дочитываешь
}

const DAYS_FROM = 3; // по двум книгам «обычно» не говорим
const median = (l: number[]) => {
  const s = [...l].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};
function tally<K>(list: K[]): [K, number][] {
  const m = new Map<K, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

export const yearsOf = (all: MyBook[]) => [...new Set(all.flatMap((b) => (b.dones ?? []).map((d) => d.slice(0, 4))))].sort().reverse();

export function statsOf(all: MyBook[], year: string): Stats {
  // перечитал в том же году — книга одна
  const list = all.filter((b) => (year ? b.dones?.some((d) => d.startsWith(year)) : b.status === 'done' || b.dones?.length));
  const last = (b: MyBook) => b.dones!.filter((d) => d.startsWith(year)).at(-1)!;
  const dated = list.filter((b) => b.dones?.length);
  let bars: Stats['bars'];
  if (year) bars = Array.from({ length: 12 }, (_, m) => ({ key: String(m), n: dated.filter((b) => Number(last(b).slice(5, 7)) === m + 1).length }));
  else {
    const years = yearsOf(all);
    const from = Math.max(Number(years.at(-1)), Number(years[0]) - 7);
    bars = years.length ? Array.from({ length: Number(years[0]) - from + 1 }, (_, i) => ({ key: String(from + i), n: dated.filter((b) => b.dones!.some((d) => d.startsWith(String(from + i)))).length })) : [];
  }
  const ratings = Array.from({ length: 10 }, () => 0);
  for (const b of list) if (b.rating) ratings[b.rating * 2 - 1]!++;
  // начало известно только у последнего чтения, поэтому сравниваем его с последним днём
  const spans = dated.flatMap((b) => (b.status === 'done' && b.began && b.dones!.at(-1)!.startsWith(year) && b.began <= b.dones!.at(-1)! ? [daysBetween(b.began, b.dones!.at(-1)!) + 1] : []));
  return {
    books: list.length,
    pages: list.reduce((n, b) => n + (b.pages ?? 0), 0),
    unknown: list.filter((b) => !b.pages).length,
    bars,
    ratings,
    felt: tally(list.flatMap((b) => b.felt ?? [])),
    told: list.filter((b) => b.felt?.length).length,
    sizes: SIZES.map((_, i) => list.filter((b) => sizeOf(b.pages) === i).length),
    authors: tally(list.flatMap((b) => b.directors ?? [])).filter(([, n]) => n > 1).slice(0, 5),
    days: spans.length >= DAYS_FROM ? median(spans) : null,
  };
}

const LANG_SORT = (a: string, b: string) => a.localeCompare(b, ['ru', 'uz', 'en'], { sensitivity: 'base', numeric: true });
export const SORTS = ['new', 'title', 'author', 'rating', 'pages'] as const;
export type Sort = (typeof SORTS)[number];
const surname = (b: MyBook) => b.directors?.[0]?.trim().split(/\s+/).at(-1) ?? '';

// Библиотека: слово из названия или имени, настроение и порядок. «Недавние» — как пришло с сервера
export function pickBooks(all: MyBook[], q: string, felt: string, sort: Sort): MyBook[] {
  const words = wordsOf(q);
  const list = all.filter((b) => {
    const text = wordsOf([b.title, ...(b.directors ?? [])].join(' '));
    return words.every((w) => text.some((t) => t.startsWith(w))) && (!felt || b.felt?.includes(felt as Felt));
  });
  if (sort === 'new') return list;
  const last = (x: string, y: string) => (!x ? 1 : 0) - (!y ? 1 : 0); // без автора — в конец
  return [...list].sort((a, b) =>
    sort === 'title' ? LANG_SORT(a.title, b.title)
    : sort === 'author' ? last(surname(a), surname(b)) || LANG_SORT(surname(a), surname(b)) || LANG_SORT(a.title, b.title)
    : sort === 'rating' ? (b.rating ?? 0) - (a.rating ?? 0)
    : (a.pages ?? Infinity) - (b.pages ?? Infinity) || 0);
}
