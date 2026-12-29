import type { MyBook } from '../api/index.ts';

// Корешки, стопки и месяц: счёт без экрана.

export const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const light = (hex: string) => {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
// Чёрный или белый, смотря что виднее: одно из двух всегда даёт контраст не ниже 4,5
export const inkOn = (hex: string) => ((light(hex) + 0.05) / 0.05 >= 1.05 / (light(hex) + 0.05) ? '000000' : 'ffffff');

// Цвета обложки ещё не посчитаны или её нет: те же чёрный, белый и серый, что у нарисованной обложки
const PLAIN: [string, string][] = [['161616', '4a4a4a'], ['ffffff', '161616'], ['e4e4e4', '4a4a4a'], ['4a4a4a', 'e4e4e4']];
export const coloursOf = (b: Pick<MyBook, 'title' | 'spine'>) => b.spine ?? PLAIN[hash(b.title) % PLAIN.length]!;

// Полоса в месяце лежит прямо на фоне: почти белый и почти чёрный цвет меняем на второй, если он ярче
export function barOf(b: Pick<MyBook, 'title' | 'spine'>) {
  const [a, c] = coloursOf(b);
  const lost = (x: string) => light(x) > 0.75 || light(x) < 0.02;
  return lost(a) && !lost(c) ? c : a;
}

const clamp = (min: number, x: number, max: number) => Math.round(Math.min(max, Math.max(min, x)));
// Толщина по числу страниц: лежит в стопке и стоит на полке
export const lying = (pages: number | null) => (pages ? clamp(16, 11 + pages / 45, 36) : 18);
export const standing = (pages: number | null) => (pages ? clamp(24, 18 + pages / 25, 56) : 30);

const ONE = 10; // до стольких книг одна стопка, рядом число
const TWO = 60;
const TALL = 640;
export const TEXT_FROM = 15; // тоньше название не пишем: не прочитать

// Стопки по порядку чтения. Книг очень много: ужимаем, чтобы стопка не выросла выше экрана
export function piles<T extends { pages: number | null }>(books: T[]): { b: T; h: number }[][] {
  const n = books.length <= ONE ? 1 : books.length <= TWO ? 2 : 3;
  const size = Math.ceil(books.length / n);
  const cols = Array.from({ length: n }, (_, i) => books.slice(i * size, (i + 1) * size));
  const top = Math.max(...cols.map((c) => c.reduce((s, b) => s + lying(b.pages), 0)));
  const k = Math.min(1, TALL / top);
  return cols.map((c) => c.map((b) => ({ b, h: Math.max(4, Math.round(lying(b.pages) * k)) })));
}

// Книги по годам, внутри по дню. Перечитанная стоит в каждом своём году, без даты — отдельно, под ключом ''
export function byYear(books: MyBook[]): Map<string, MyBook[]> {
  const rows = books.flatMap((b) => {
    const years = new Map((b.dones ?? []).map((d) => [d.slice(0, 4), d])); // в одном году остаётся последний день
    return years.size ? [...years].map(([y, d]) => ({ y, d, b })) : b.status === 'done' ? [{ y: '', d: '', b }] : [];
  });
  rows.sort((a, b) => a.d.localeCompare(b.d));
  const map = new Map<string, MyBook[]>();
  for (const { y, b } of rows) map.set(y, [...(map.get(y) ?? []), b]);
  return new Map([...map].sort(([a], [b]) => a.localeCompare(b)));
}

export interface Bar { b: MyBook; from: string; to: string; lane: number }
export const LANES = 3;

// Полосы чтения, которые задевают месяц: от первой отметки страниц до дня, когда дочитал, или до сегодня
export function barsOf(books: MyBook[], month: string, today: string): Bar[] {
  const all = books
    .flatMap((b) => {
      const to = b.status === 'in_progress' ? today : b.status === 'done' ? b.dones?.at(-1) : undefined;
      return b.began && to && b.began <= to && b.began.slice(0, 7) <= month && to.slice(0, 7) >= month ? [{ b, from: b.began, to }] : [];
    })
    .sort((x, y) => x.from.localeCompare(y.from) || x.to.localeCompare(y.to));
  const free: string[] = []; // до какого дня занята каждая дорожка
  return all.flatMap((x) => {
    let lane = free.findIndex((to) => to < x.from);
    if (lane < 0) lane = free.length;
    if (lane >= LANES) return []; // больше трёх сразу не разглядеть
    free[lane] = x.to;
    return [{ ...x, lane }];
  });
}
