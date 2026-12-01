import { type Counts, ratingAtPercentile, scaleState } from './scale.ts';

// Прогноз оценки: как фильм оценили люди с похожим вкусом,
// переведённое из их шкал в твою. Сравниваем перцентили, а не звёзды,
// поэтому строгий и щедрый человек считаются честно.

export interface NeighborRating {
  similarity: number; // 0…1, из совпадения вкусов
  percentile: number; // где фильм стоит на шкале соседа, 0…1
}

export interface Prediction {
  low: number;
  high: number;
  percentile: number;
  basedOn: number;
}

export const PREDICTION_MIN_NEIGHBORS = 3;
export const PREDICTION_MIN_SIMILARITY = 0.55;

export function predict(myCounts: Counts, neighbors: readonly NeighborRating[]): Prediction | null {
  if (!scaleState(myCounts).ready) return null;
  const used = neighbors.filter((n) => n.similarity >= PREDICTION_MIN_SIMILARITY);
  if (used.length < PREDICTION_MIN_NEIGHBORS) return null;

  // Вес растёт быстрее похожести: очень похожие люди важнее.
  const w = used.map((n) => n.similarity ** 2);
  const wSum = w.reduce((a, b) => a + b, 0);
  const p = used.reduce((s, n, i) => s + n.percentile * w[i]!, 0) / wSum;
  const variance = used.reduce((s, n, i) => s + w[i]! * (n.percentile - p) ** 2, 0) / wSum;
  const spread = Math.min(0.2, Math.sqrt(variance));

  const a = ratingAtPercentile(myCounts, Math.max(0, p - spread));
  const b = ratingAtPercentile(myCounts, Math.min(1, p + spread));
  return { low: Math.min(a, b), high: Math.max(a, b), percentile: p, basedOn: used.length };
}

// «4–4,5» или «4,5»
export function predictionLabel(pr: Prediction): string {
  const f = (x: number) => String(x).replace('.', ',');
  return pr.low === pr.high ? f(pr.low) : `${f(pr.low)}–${f(pr.high)}`;
}
