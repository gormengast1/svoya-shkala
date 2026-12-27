// «Итоги года» по записям дневника. Чистая функция: на вход — записи за год,
// на выход — всё, что показывает экран итогов.

export interface RecapEntry {
  workId: string;
  title: string;
  poster: string | null;
  watchedOn: string; // YYYY-MM-DD
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  runtimeMin: number | null;
  genres: string[] | null;
  countries: string[] | null;
  released?: number | null; // год выхода фильма
}

export interface Recap {
  year: number;
  films: number; // разных фильмов
  entries: number; // всех записей, с пересмотрами
  rewatches: number;
  inCinema: number;
  hours: number;
  average: number | null;
  byMonth: number[]; // 12 чисел
  byWeekday: number[]; // 7 чисел, с понедельника
  streak: { days: number; to: string } | null; // дней подряд с фильмом
  gap: number; // самый долгий перерыв между просмотрами, дней
  oldest: { workId: string; title: string; year: number } | null;
  topRated: { workId: string; title: string; poster: string | null; rating: number }[];
  genres: { name: string; n: number }[];
  countries: { code: string; n: number }[];
  busiestDay: { date: string; n: number } | null;
}

const top = (m: Map<string, number>, k: number) =>
  [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k);

// Дни просмотров по порядку → самая длинная серия и самый долгий перерыв.
function rhythm(days: string[]): Pick<Recap, 'streak' | 'gap'> {
  let run = 1;
  let gap = 0;
  let streak: Recap['streak'] = null;
  for (let i = 1; i < days.length; i++) {
    const n = Math.round((Date.parse(days[i]!) - Date.parse(days[i - 1]!)) / 86_400_000);
    run = n === 1 ? run + 1 : 1;
    if (run > (streak?.days ?? 1)) streak = { days: run, to: days[i]! };
    gap = Math.max(gap, n - 1);
  }
  return { streak, gap };
}

export function buildRecap(year: number, rows: RecapEntry[]): Recap {
  const inYear = rows.filter((r) => r.watchedOn.startsWith(`${year}-`));
  const byMonth = new Array(12).fill(0) as number[];
  const byWeekday = new Array(7).fill(0) as number[];
  let oldest: Recap['oldest'] = null;
  const genres = new Map<string, number>();
  const countries = new Map<string, number>();
  const days = new Map<string, number>();
  const seen = new Set<string>();
  // для лучших — последняя оценка каждого фильма в году
  const lastRating = new Map<string, RecapEntry>();
  let minutes = 0;
  let sum = 0;
  let rated = 0;

  for (const r of inYear) {
    byMonth[Number(r.watchedOn.slice(5, 7)) - 1]! += 1;
    days.set(r.watchedOn, (days.get(r.watchedOn) ?? 0) + 1);
    byWeekday[(new Date(`${r.watchedOn}T00:00:00Z`).getUTCDay() + 6) % 7]! += 1;
    if (r.released && (!oldest || r.released < oldest.year)) oldest = { workId: r.workId, title: r.title, year: r.released };
    minutes += r.runtimeMin ?? 0;
    if (r.rating != null) {
      sum += r.rating;
      rated += 1;
      const prev = lastRating.get(r.workId);
      if (!prev || prev.watchedOn <= r.watchedOn) lastRating.set(r.workId, r);
    }
    if (!seen.has(r.workId)) {
      seen.add(r.workId);
      for (const g of r.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + 1);
      for (const c of r.countries ?? []) countries.set(c, (countries.get(c) ?? 0) + 1);
    }
  }

  const busiest = top(days, 1)[0];
  return {
    year,
    films: seen.size,
    entries: inYear.length,
    rewatches: inYear.filter((r) => r.rewatch).length,
    inCinema: inYear.filter((r) => r.inCinema).length,
    hours: Math.round(minutes / 60),
    average: rated ? Math.round((sum / rated) * 100) / 100 : null,
    byMonth,
    byWeekday,
    ...rhythm([...days.keys()].sort()),
    oldest,
    topRated: [...lastRating.values()]
      .sort((a, b) => b.rating! - a.rating! || Number(b.liked) - Number(a.liked) || b.watchedOn.localeCompare(a.watchedOn))
      .slice(0, 12)
      .map((r) => ({ workId: r.workId, title: r.title, poster: r.poster, rating: r.rating! })),
    genres: top(genres, 5).map(([name, n]) => ({ name, n })),
    countries: top(countries, 5).map(([code, n]) => ({ code, n })),
    busiestDay: busiest && busiest[1] > 1 ? { date: busiest[0], n: busiest[1] } : null,
  };
}
