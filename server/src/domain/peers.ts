import { emptyCounts, RATING_STEPS, stepIndex } from './scale.ts';

// «Наравне с…»: какие фильмы у человека стоят на той же оценке.
// На одной отметке могут стоять сотни фильмов, поэтому показываем те, с которыми
// проще сравнить: похожие на этот и те, что человек помнит. Веса — предположение,
// их нужно сверить на бете (открывают ли эти карточки, меняют ли после них оценку).

export interface PeerWork {
  id: string;
  title: string;
  year: number | null;
  poster: string | null;
  rating: number;
  genres: readonly string[] | null;
  directors: readonly string[] | null;
  watchedOn: string | null;
  liked: boolean;
}

export type PeerTarget = Pick<PeerWork, 'id' | 'year' | 'genres' | 'directors'>;
export type Peer = Pick<PeerWork, 'id' | 'title' | 'year' | 'poster'>;

const DAY = 86_400_000;

export function closeness(target: PeerTarget, w: PeerWork, now: number): number {
  let s = 0;
  if (w.directors?.some((d) => target.directors?.includes(d))) s += 4;

  const mine = new Set(target.genres ?? []);
  const theirs = w.genres ?? [];
  const common = theirs.filter((g) => mine.has(g)).length;
  const all = new Set([...mine, ...theirs]).size;
  if (all) s += (2 * common) / all;

  if (target.year != null && w.year != null) s += Math.max(0, 1 - Math.abs(target.year - w.year) / 20);

  // помнит: смотрел недавно (за два года вклад сходит на нет) или отметил «Нравится»
  if (w.watchedOn) s += Math.max(0, 1 - (now - Date.parse(w.watchedOn)) / (730 * DAY));
  if (w.liked) s += 0.5;
  return s;
}

// Десять рядов, по одному на шаг шкалы: пока человек ведёт пальцем, сеть не нужна.
export function peersByStep(target: PeerTarget, rated: readonly PeerWork[], perStep = 12, now = Date.now()): Peer[][] {
  const rows = RATING_STEPS.map(() => [] as { w: PeerWork; s: number }[]);
  for (const w of rated) if (w.id !== target.id) rows[stepIndex(w.rating)]!.push({ w, s: closeness(target, w, now) });
  return rows.map((r) =>
    r
      .sort((a, b) => b.s - a.s || (b.w.watchedOn ?? '').localeCompare(a.w.watchedOn ?? '') || a.w.id.localeCompare(b.w.id))
      .slice(0, perStep)
      .map(({ w }) => ({ id: w.id, title: w.title, year: w.year, poster: w.poster })),
  );
}

// Шкала, на которой этот фильм стоит не там, где сохранён: пока правка едет на сервер.
export function moveRating(counts: readonly number[], from: number | null, to: number | null): number[] {
  const c = counts.length ? [...counts] : emptyCounts();
  if (from != null) c[stepIndex(from)] = Math.max(0, c[stepIndex(from)]! - 1);
  if (to != null) c[stepIndex(to)]! += 1;
  return c;
}
