// Сопоставление строки импорта с каталогом (TMDB, Google Books):
// берём самое похожее по названию и году. Ниже порога — «не нашлось», человек поправит сам.

export const MATCH_THRESHOLD = 0.75;

export interface Candidate {
  id: string;
  title: string;
  originalTitle?: string;
  year: number | null;
  popularity?: number;
  posterPath?: string | null;
}

export function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ё/g, 'е')
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Похожесть по биграммам символов (коэффициент Дайса), 0…1.
export function titleSimilarity(a: string, b: string): number {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const gx = grams(x);
  const gy = grams(y);
  let inter = 0;
  for (const [g, n] of gx) inter += Math.min(n, gy.get(g) ?? 0);
  return (2 * inter) / (x.length - 1 + (y.length - 1));
}

export function scoreCandidate(title: string, year: number | null, c: Candidate): number {
  const t = Math.max(titleSimilarity(title, c.title), c.originalTitle ? titleSimilarity(title, c.originalTitle) : 0);
  let y = 0.5; // год неизвестен
  if (year != null && c.year != null) {
    const d = Math.abs(year - c.year);
    y = d === 0 ? 1 : d === 1 ? 0.7 : 0;
  }
  return t * 0.75 + y * 0.25;
}

export function bestMatch(
  title: string,
  year: number | null,
  candidates: readonly Candidate[],
): { candidate: Candidate; confidence: number } | null {
  let best: { candidate: Candidate; confidence: number } | null = null;
  for (const c of candidates) {
    const s = scoreCandidate(title, year, c);
    // при равенстве — популярнее
    if (!best || s > best.confidence || (s === best.confidence && (c.popularity ?? 0) > (best.candidate.popularity ?? 0))) {
      best = { candidate: c, confidence: s };
    }
  }
  return best && best.confidence >= MATCH_THRESHOLD ? best : null;
}
