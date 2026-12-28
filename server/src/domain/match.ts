// Совпадение вкусов для «Людей» и знакомств.
// Сравниваем общие фильмы и книги по перцентилям (своя шкала у каждого),
// редкие и сильные совпадения весят больше.

export const MATCH_MIN_RATINGS = 30; // вход в знакомства
export const MATCH_MIN_COMMON = 5;

export interface RatedWork {
  workId: string;
  rating: number; // 0,5…5
  percentile: number; // на шкале владельца
}

export interface MatchInput {
  a: readonly RatedWork[];
  b: readonly RatedWork[];
  // сколько наших пользователей оценили работу; нет данных — считаем популярной
  ratersCount: (workId: string) => number;
  sharedWants?: number; // общее «Хочу»
  sharedEvents?: number; // показы, куда оба нажали «иду» или «хочу»
  meanA?: number | null; // средняя оценка — «оба строже большинства»
  meanB?: number | null;
  minRatings?: number; // сколько оценок нужно каждому, без него порог знакомств
}

export type Reason =
  | { kind: 'both-loved'; workIds: string[] }
  | { kind: 'both-want'; count: number }
  | { kind: 'same-event'; count: number }
  | { kind: 'similar-strictness' };

export interface MatchResult {
  score: number; // 0…1, на экране — проценты
  common: number;
  reasons: Reason[]; // 2–3 сильнейшие, для анкеты
  biggestDisagreement: { workId: string; a: number; b: number } | null; // только для чата
}

// Чем меньше людей видели, тем больше значит совпадение. 1 при 1 зрителе, ~0,3 при 10 000.
export function rarityWeight(raters: number): number {
  return 1 / (1 + Math.log10(Math.max(1, raters)) * 0.6);
}

// Сила чувства: обе пятёрки или обе единицы значат больше, чем обе тройки.
export function intensityWeight(pa: number, pb: number): number {
  return 0.5 + Math.abs(pa - 0.5) + Math.abs(pb - 0.5);
}

export function computeMatch(input: MatchInput): MatchResult | null {
  const need = input.minRatings ?? MATCH_MIN_RATINGS;
  if (input.a.length < need || input.b.length < need) return null;
  const byB = new Map(input.b.map((w) => [w.workId, w]));
  let wSum = 0;
  let agreeSum = 0;
  let common = 0;
  const loved: { workId: string; raters: number }[] = [];
  let worst: MatchResult['biggestDisagreement'] = null;
  let worstDiff = -1;

  for (const wa of input.a) {
    const wb = byB.get(wa.workId);
    if (!wb) continue;
    common++;
    const raters = input.ratersCount(wa.workId);
    const w = rarityWeight(raters) * intensityWeight(wa.percentile, wb.percentile);
    const diff = Math.abs(wa.percentile - wb.percentile);
    wSum += w;
    agreeSum += w * (1 - diff);
    if (wa.rating >= 4.5 && wb.rating >= 4.5) loved.push({ workId: wa.workId, raters });
    if (diff > worstDiff) {
      worstDiff = diff;
      worst = { workId: wa.workId, a: wa.rating, b: wb.rating };
    }
  }
  if (common < MATCH_MIN_COMMON || wSum === 0) return null;

  // Мало общих — тянем к середине, чтобы 5 случайных совпадений не дали 100%.
  const raw = agreeSum / wSum;
  const confidence = Math.min(1, common / 40);
  let score = 0.5 + (raw - 0.5) * confidence;
  score += Math.min(0.05, (input.sharedWants ?? 0) * 0.005) + Math.min(0.05, (input.sharedEvents ?? 0) * 0.02);
  score = Math.max(0, Math.min(1, score));

  const reasons: { r: Reason; strength: number }[] = [];
  if (loved.length) {
    loved.sort((x, y) => x.raters - y.raters);
    reasons.push({ r: { kind: 'both-loved', workIds: loved.slice(0, 3).map((l) => l.workId) }, strength: 1 + loved.length / 3 });
  }
  if ((input.sharedEvents ?? 0) > 0) reasons.push({ r: { kind: 'same-event', count: input.sharedEvents! }, strength: 1.5 });
  if ((input.sharedWants ?? 0) >= 3) reasons.push({ r: { kind: 'both-want', count: input.sharedWants! }, strength: 0.8 + input.sharedWants! / 20 });
  if (input.meanA != null && input.meanB != null && Math.abs(input.meanA - input.meanB) < 0.2) {
    reasons.push({ r: { kind: 'similar-strictness' }, strength: 0.6 });
  }
  reasons.sort((x, y) => y.strength - x.strength);

  return {
    score,
    common,
    reasons: reasons.slice(0, 3).map((x) => x.r),
    biggestDisagreement: worstDiff >= 0.4 ? worst : null,
  };
}
