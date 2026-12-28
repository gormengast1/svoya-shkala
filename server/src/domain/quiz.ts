// Киноквиз дня: пять вопросов, одни на всех. Здесь правила без базы и сети.

type Name = { ru: string; en: string };
export type QuizFilm = Name & { id: number; year: number | null; poster: string | null };
export type Question =
  | { kind: 'still'; image: string; options: QuizFilm[]; right: number }
  | { kind: 'director'; film: QuizFilm; options: Name[]; right: number }
  | { kind: 'higher'; options: (QuizFilm & { rating: number })[]; right: number };

export const QUIZ_CROWD = 5; // со скольких сыгравших показываем среднее
const GAP = 0.4; // разница в оценке, которую ещё можно почувствовать

export interface PoolFilm extends QuizFilm {
  origin: string;
  genres: number[];
  rating: number;
  still: string | null; // главный кадр, он самый узнаваемый
}

export function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// Части одной серии рядом не ставим: по кадру «Гарри Поттера» номер части не угадать
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
export const alike = (a: Name, b: Name) => a.ru === b.ru || words(a.ru).some((w) => words(b.ru).includes(w)) || words(a.en).some((w) => words(b.en).includes(w));

// Неправильные ответы похожи на правильный: та же страна, жанр и время. Иначе ответ виден сразу
export function rivals(film: PoolFilm, pool: readonly PoolFilm[], n: number, rand: () => number): PoolFilm[] {
  const near = (x: PoolFilm) =>
    (x.origin === film.origin ? 3 : 0) + x.genres.filter((g) => film.genres.includes(g)).length - Math.abs((x.year ?? 0) - (film.year ?? 0)) / 10 + rand();
  const out: PoolFilm[] = [];
  for (const { x } of pool.map((x) => ({ x, near: near(x) })).sort((a, b) => b.near - a.near)) {
    if (x.id !== film.id && !alike(x, film) && !out.some((o) => o.id === x.id || alike(o, x))) out.push(x);
    if (out.length === n) break;
  }
  return out;
}

// Пара для «что оценили выше»
export function rivalPair(pool: readonly PoolFilm[], rand: () => number): [PoolFilm, PoolFilm] | null {
  for (const a of shuffled(pool, rand)) {
    const b = rivals(a, pool.filter((x) => Math.abs(x.rating - a.rating) >= GAP), 1, rand)[0];
    if (b) return rand() < 0.5 ? [a, b] : [b, a];
  }
  return null;
}

export const filmOf = ({ id, ru, en, year, poster }: QuizFilm): QuizFilm => ({ id, ru, en, year, poster });
