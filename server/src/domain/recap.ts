import { moodsOf, themesOf } from './themes.ts';

// Итоги года по записям дневника. Чистая функция: на вход записи человека за всё время
// (прошлое нужно для сравнения), на выход всё, что показывает экран.

export interface RecapEntry {
  workId: string;
  title: string;
  poster: string | null;
  watchedOn: string | null; // YYYY-MM-DD; null — смотрел, но не помнит когда
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  runtimeMin: number | null;
  genres: string[] | null;
  countries: string[] | null;
  released: number | null; // год выхода фильма
  directors: string[] | null;
  // дальше только у фильмов этого года, у остальных null
  actors: string[] | null;
  keywords: string[] | null;
  vote: number | null; // средняя у всех, 0…10
  votes: number | null;
}

export interface RecapFilm { id: string; title: string; year: number | null; poster: string | null; rating: number | null; liked: boolean }
export interface Group { name: string; ids: string[] }
export interface Span { from: string; to: string; days: number }

export interface Recap {
  year: number;
  films: number; // разных фильмов
  entries: number; // всех записей, с повторами
  rewatches: number;
  inCinema: number;
  hours: number;
  average: number | null;
  past: { films: number; whole: boolean } | null; // прошлый год: целиком или на то же число
  works: Record<string, RecapFilm>; // все фильмы года, оценка последняя за год
  log: { date: string; id: string; rating: number | null; again: boolean; liked: boolean; cinema: boolean }[]; // по порядку
  streak: Span | null; // дней подряд с фильмом
  gap: Span | null; // самый долгий перерыв
  busiest: { date: string; n: number } | null;
  byWeekday: number[]; // с понедельника
  best: string[];
  bestNew: string[]; // из вышедшего в этом году
  era: { median: number; before: number | null; decades: { from: number; ids: string[] }[] } | null;
  genres: (Group & { share: number; before: number | null })[]; // доли в процентах
  themes: Group[];
  moods: Group[];
  directors: Group[];
  found: (Group & { average: number | null })[]; // режиссёры, которых раньше не было
  actors: Group[];
  countries: (Group & { first: boolean })[];
  changed: { id: string; was: number; now: number }[]; // повтор с другой оценкой
  above: { id: string; mine: number; all: number }[]; // нравится больше, чем остальным
  below: { id: string; mine: number; all: number }[];
  rare: { id: string; votes: number } | null;
  edges: { longest: Edge | null; shortest: Edge | null; oldest: Edge | null };
  waiting: number; // у скольких фильмов ещё нет подробностей из базы
}
interface Edge { id: string; n: number }

const KNOWN = 20; // с меньшим прошлым «впервые» и «обычно» ничего не значат
const VOTES = 50; // средняя по нескольким голосам случайна
const RARE = 10; // меньше голосов — это пустая карточка в TMDB, а не редкость
const DAY = 86_400_000;

const round = (n: number, k = 100) => Math.round(n * k) / k;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;
const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);

// Что встречается у фильмов чаще всего. Один фильм считается один раз.
function tally(films: readonly RecapEntry[], of: (f: RecapEntry) => readonly string[] | null, min: number): Group[] {
  const m = new Map<string, string[]>();
  for (const f of films) for (const name of new Set(of(f) ?? [])) m.set(name, [...(m.get(name) ?? []), f.workId]);
  return [...m]
    .map(([name, ids]) => ({ name, ids }))
    .filter((g) => g.ids.length >= min)
    .sort((a, b) => b.ids.length - a.ids.length || a.name.localeCompare(b.name));
}

function rhythm(days: string[]): Pick<Recap, 'streak' | 'gap'> {
  let from = days[0]!;
  let streak: Span | null = null;
  let gap: Span | null = null;
  for (let i = 1; i < days.length; i++) {
    const n = Math.round((Date.parse(days[i]!) - Date.parse(days[i - 1]!)) / DAY);
    if (n > 1) {
      from = days[i]!;
      if (n - 1 > (gap?.days ?? 1)) gap = { from: shift(days[i - 1]!, 1), to: shift(days[i]!, -1), days: n - 1 };
    } else {
      const run = Math.round((Date.parse(days[i]!) - Date.parse(from)) / DAY) + 1;
      if (run > (streak?.days ?? 2)) streak = { from, to: days[i]!, days: run };
    }
  }
  return { streak, gap };
}

export function buildRecap(year: number, rows: readonly RecapEntry[], today: string): Recap {
  const start = `${year}-01-01`;
  const dated = rows.filter((r) => r.watchedOn).sort((a, b) => a.watchedOn!.localeCompare(b.watchedOn!));
  const mine = dated.filter((r) => r.watchedOn!.startsWith(`${year}-`));

  // Каждый фильм один раз: последняя запись года, оценка последняя из поставленных
  const byWork = new Map<string, RecapEntry>();
  for (const r of mine) {
    const prev = byWork.get(r.workId);
    byWork.set(r.workId, { ...r, rating: r.rating ?? prev?.rating ?? null, liked: r.liked || !!prev?.liked });
  }
  const films = [...byWork.values()];

  // Виденное до этого года. Без даты: считаем, что раньше, иначе старое окажется «открытием»
  const earlier = new Map<string, RecapEntry>();
  for (const r of [...rows.filter((x) => !x.watchedOn), ...dated.filter((x) => x.watchedOn! < start)]) {
    earlier.set(r.workId, { ...r, rating: r.rating ?? earlier.get(r.workId)?.rating ?? null });
  }
  const past = [...earlier.values()];
  const known = past.length >= KNOWN;

  const whole = today.slice(0, 4) !== String(year);
  const until = whole ? `${year - 1}-12-31` : `${year - 1}${today.slice(4)}`;
  const lastYear = new Set(dated.filter((r) => r.watchedOn!.startsWith(`${year - 1}-`) && r.watchedOn! <= until).map((r) => r.workId)).size;

  const perDay = new Map<string, number>();
  const byWeekday = new Array(7).fill(0) as number[];
  for (const r of mine) {
    perDay.set(r.watchedOn!, (perDay.get(r.watchedOn!) ?? 0) + 1);
    byWeekday[(new Date(`${r.watchedOn}T00:00:00Z`).getUTCDay() + 6) % 7]! += 1;
  }
  const busiest = [...perDay].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

  const byTaste = films
    .filter((f) => f.rating != null)
    .sort((a, b) => b.rating! - a.rating! || Number(b.liked) - Number(a.liked) || b.watchedOn!.localeCompare(a.watchedOn!));
  const good = byTaste.filter((f) => f.rating! >= 3.5);

  const years = films.filter((f) => f.released).map((f) => f.released!);
  const pastYears = past.filter((f) => f.released).map((f) => f.released!);
  const decades = tally(films, (f) => (f.released ? [String(Math.floor(f.released / 10) * 10)] : null), 1);

  const share = (n: number, of: number) => Math.round((n / of) * 100);
  const withGenres = films.filter((f) => f.genres?.length).length;
  const pastGenres = past.filter((f) => f.genres?.length);

  const seenDirectors = new Set(past.flatMap((f) => f.directors ?? []));
  const seenCountries = new Set(past.flatMap((f) => f.countries ?? []));
  const directors = tally(films, (f) => f.directors, 1);
  const ratingOf = (id: string) => byWork.get(id)!.rating;

  const last = new Map<string, number>();
  for (const f of past) if (f.rating != null) last.set(f.workId, f.rating);
  const changed = new Map<string, { id: string; was: number; now: number }>();
  for (const r of mine) {
    if (r.rating == null) continue;
    const was = changed.get(r.workId)?.was ?? last.get(r.workId);
    if (was != null && was !== r.rating) changed.set(r.workId, { id: r.workId, was, now: r.rating });
    else changed.delete(r.workId);
    if (!last.has(r.workId)) last.set(r.workId, r.rating);
  }

  // Наши оценки 0,5…5, у базы 0…10
  const judged = films
    .filter((f) => f.rating != null && f.vote && (f.votes ?? 0) >= VOTES)
    .map((f) => ({ id: f.workId, mine: f.rating!, all: round(f.vote! / 2, 10) }))
    .sort((a, b) => b.mine - b.all - (a.mine - a.all));
  const rare = films.filter((f) => (f.votes ?? 0) >= RARE).sort((a, b) => a.votes! - b.votes!)[0];

  const edge = (of: (f: RecapEntry) => number | null, sign: 1 | -1): Edge | null => {
    const f = films.filter((x) => of(x)).sort((a, b) => sign * (of(a)! - of(b)!))[0];
    return f ? { id: f.workId, n: of(f)! } : null;
  };

  return {
    year,
    films: films.length,
    entries: mine.length,
    rewatches: mine.filter((r) => r.rewatch).length,
    inCinema: mine.filter((r) => r.inCinema).length,
    hours: Math.round(mine.reduce((s, r) => s + (r.runtimeMin ?? 0), 0) / 60),
    average: ((a) => (a == null ? null : round(a)))(mean(mine.filter((r) => r.rating != null).map((r) => r.rating!))),
    past: lastYear ? { films: lastYear, whole } : null,
    works: Object.fromEntries(films.map((f) => [f.workId, { id: f.workId, title: f.title, year: f.released, poster: f.poster, rating: f.rating, liked: f.liked }])),
    log: mine.map((r) => ({ date: r.watchedOn!, id: r.workId, rating: r.rating, again: r.rewatch, liked: r.liked, cinema: r.inCinema })),
    ...(perDay.size ? rhythm([...perDay.keys()]) : { streak: null, gap: null }),
    busiest: busiest && busiest[1] > 1 ? { date: busiest[0], n: busiest[1] } : null,
    byWeekday,
    best: good.slice(0, 12).map((f) => f.workId),
    bestNew: good.filter((f) => f.released === year).slice(0, 12).map((f) => f.workId),
    era: years.length >= 5
      ? {
          median: median(years),
          before: known && pastYears.length >= KNOWN ? median(pastYears) : null,
          decades: decades.map((d) => ({ from: Number(d.name), ids: d.ids })).sort((a, b) => a.from - b.from),
        }
      : null,
    genres: tally(films, (f) => f.genres, 2)
      .slice(0, 6)
      .map((g) => ({
        ...g,
        share: share(g.ids.length, withGenres),
        before: pastGenres.length >= KNOWN ? share(pastGenres.filter((f) => f.genres!.includes(g.name)).length, pastGenres.length) : null,
      })),
    themes: tally(films, (f) => themesOf(f.keywords ?? []), 3).slice(0, 5),
    moods: tally(films, (f) => moodsOf(f.keywords ?? []), 3).slice(0, 3),
    directors: directors.filter((d) => d.ids.length > 1).slice(0, 3),
    found: known
      ? directors
          .filter((d) => !seenDirectors.has(d.name))
          .map((d) => ({ ...d, average: ((a) => (a == null ? null : round(a, 10)))(mean(d.ids.map(ratingOf).filter((r) => r != null))) }))
          .filter((d) => (d.average ?? 0) >= 4)
          .sort((a, b) => b.ids.length - a.ids.length || b.average! - a.average! || a.name.localeCompare(b.name))
          .slice(0, 3)
      : [],
    actors: tally(films, (f) => f.actors, 2).slice(0, 3),
    countries: tally(films, (f) => f.countries, 1).map((c) => ({ ...c, first: known && !seenCountries.has(c.name) })),
    changed: [...changed.values()].sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was)).slice(0, 6),
    above: judged.filter((j) => j.mine - j.all >= 0.7).slice(0, 3),
    below: judged.filter((j) => j.all - j.mine >= 0.7).reverse().slice(0, 3),
    rare: rare ? { id: rare.workId, votes: rare.votes! } : null,
    edges: { longest: edge((f) => f.runtimeMin, -1), shortest: edge((f) => f.runtimeMin, 1), oldest: edge((f) => f.released, 1) },
    waiting: films.filter((f) => f.keywords == null).length,
  };
}

// Чьи итоги предлагать. Весь январь прошлый год: новый ещё пустой, а за итогами приходят как раз теперь.
// years — годы с записями; null, если их ещё не знаем
export function recapYear(years: { year: number; n: number; books: number }[] | null, now = new Date()): number {
  const year = now.getFullYear();
  const has = (y: number) => !years || years.some((x) => x.year === y && x.n + x.books > 0);
  return now.getMonth() === 0 && has(year - 1) ? year - 1 : year;
}
