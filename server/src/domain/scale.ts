// «Своя шкала»: где оценка стоит среди всех оценок человека.
// Храним 10 счётчиков — сколько раз человек поставил 0,5; 1; … 5.

export const RATING_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const;
export type Counts = readonly number[]; // длина 10, индекс = шаг оценки

// Шкала появляется после 10 оценок, среди которых минимум 4 разных значения.
export const SCALE_MIN_RATINGS = 10;
export const SCALE_MIN_DISTINCT = 4;

export function emptyCounts(): number[] {
  return new Array(RATING_STEPS.length).fill(0);
}

export function stepIndex(rating: number): number {
  const i = Math.round(rating * 2) - 1;
  if (i < 0 || i >= RATING_STEPS.length || Math.abs(rating * 2 - Math.round(rating * 2)) > 1e-9) {
    throw new RangeError(`Оценка должна быть от 0,5 до 5 с шагом 0,5, а пришло ${rating}`);
  }
  return i;
}

export function countsFrom(ratings: Iterable<number>): number[] {
  const c = emptyCounts();
  for (const r of ratings) c[stepIndex(r)]! += 1;
  return c;
}

export function addRating(counts: Counts, rating: number, delta = 1): number[] {
  const c = [...counts];
  const i = stepIndex(rating);
  c[i] = Math.max(0, (c[i] ?? 0) + delta);
  return c;
}

export function total(counts: Counts): number {
  return counts.reduce((a, b) => a + b, 0);
}

export function distinctValues(counts: Counts): number {
  return counts.filter((n) => n > 0).length;
}

export type ScaleState =
  | { ready: true; total: number }
  | { ready: false; total: number; ratingsLeft: number; distinctLeft: number };

// Что показать вместо кривой, пока шкалы нет: «ещё 3 оценки до твоей шкалы».
export function scaleState(counts: Counts): ScaleState {
  const t = total(counts);
  const d = distinctValues(counts);
  if (t >= SCALE_MIN_RATINGS && d >= SCALE_MIN_DISTINCT) return { ready: true, total: t };
  return {
    ready: false,
    total: t,
    ratingsLeft: Math.max(0, SCALE_MIN_RATINGS - t),
    distinctLeft: Math.max(0, SCALE_MIN_DISTINCT - d),
  };
}

// Перцентиль оценки: доля оценок ниже + половина равных. 0…1.
// «4,5 — выше 93% твоих» = percentile 0,93.
export function percentile(counts: Counts, rating: number): number {
  const t = total(counts);
  if (t === 0) return 0.5;
  const i = stepIndex(rating);
  let below = 0;
  for (let k = 0; k < i; k++) below += counts[k] ?? 0;
  return (below + (counts[i] ?? 0) / 2) / t;
}

// Обратное: какая оценка этого человека стоит ближе всего к перцентилю p.
// Нужно, чтобы перевести чужую оценку в твою шкалу.
export function ratingAtPercentile(counts: Counts, p: number): number {
  const t = total(counts);
  if (t === 0) return 3;
  let best: number = RATING_STEPS[0];
  let bestDist = Infinity;
  for (const r of RATING_STEPS) {
    if ((counts[stepIndex(r)] ?? 0) === 0) continue;
    const d = Math.abs(percentile(counts, r) - p);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

// Средняя оценка: для «строже 72% людей» и итогов.
export function mean(counts: Counts): number | null {
  const t = total(counts);
  if (t === 0) return null;
  let s = 0;
  counts.forEach((n, i) => (s += n * RATING_STEPS[i]!));
  return s / t;
}

// Текст подписи под оценкой. Округляем вниз, чтобы не хвалить лишний процент.
export function percentileLabel(p: number): string {
  const pct = Math.floor(p * 100);
  if (pct >= 99) return 'одна из лучших твоих оценок';
  if (pct <= 1) return 'ниже всех твоих оценок';
  return `выше ${pct}% твоих`;
}
