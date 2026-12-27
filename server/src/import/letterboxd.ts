import { parseCsvObjects } from './csv.ts';

// Экспорт Letterboxd (Settings → Data → Export) — ZIP с CSV.
// Берём diary.csv (просмотры с датами), reviews.csv (тексты), ratings.csv и watched.csv
// (фильмы без записи в дневнике), watchlist.csv (→ «Хочу»), likes/films.csv (→ «Нравится»).
// Из profile.csv нужны только четыре любимых фильма: почту, имя и город не читаем.

export interface ImportedEntry {
  watchedOn: string | null; // YYYY-MM-DD или null, если дата неизвестна
  rating: number | null;
  ratingThen?: number | null; // в дневнике стояла другая оценка, фильм переоценён позже
  rewatch: boolean;
  review: string | null;
  tags: string[];
}

export interface ImportedFilm {
  title: string;
  year: number | null;
  letterboxdUri: string | null;
  entries: ImportedEntry[];
  want: boolean;
  liked: boolean;
  favorite?: number; // место среди четырёх любимых, с нуля
}

export type LetterboxdFiles = Partial<
  Record<'diary.csv' | 'reviews.csv' | 'ratings.csv' | 'watched.csv' | 'watchlist.csv' | 'likes/films.csv' | 'profile.csv', string>
>;

const WANTED = ['diary.csv', 'reviews.csv', 'ratings.csv', 'watched.csv', 'watchlist.csv', 'likes/films.csv', 'profile.csv'] as const;

// Что вообще стоит распаковывать; точный путь проверит pickLetterboxdFiles
export const isLetterboxdFile = (path: string) => !/(^|\/)(__MACOSX|deleted|orphaned)\//.test(path) && WANTED.some((name) => path === name || path.endsWith(`/${name}`));

// Нужные файлы по точному пути: в deleted/ и orphaned/ лежат одноимённые CSV, их брать нельзя.
// Если архив перепаковали вместе с папкой, отбрасываем эту общую папку.
export function pickLetterboxdFiles(entries: Record<string, string>): LetterboxdFiles {
  const paths = Object.keys(entries).filter((p) => !p.startsWith('__MACOSX/'));
  const root = paths.find((p) => /^[^/]+\/(diary|watched)\.csv$/.test(p) && !/^(deleted|orphaned|likes|lists)\//.test(p));
  const prefix = paths.includes('diary.csv') || paths.includes('watched.csv') || !root ? '' : root.slice(0, root.indexOf('/') + 1);
  const files: LetterboxdFiles = {};
  for (const name of WANTED) {
    const text = entries[prefix + name];
    if (text !== undefined) files[name] = text;
  }
  return files;
}

const key = (name: string, year: string) => `${name.toLowerCase()}|${year}`;

function num(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function tags(v: string | undefined): string[] {
  return v ? v.split(',').map((t) => t.trim()).filter(Boolean) : [];
}

export function parseLetterboxd(files: LetterboxdFiles): ImportedFilm[] {
  const films = new Map<string, ImportedFilm>();
  const film = (row: Record<string, string>): ImportedFilm => {
    const k = key(row['Name'] ?? '', row['Year'] ?? '');
    let f = films.get(k);
    if (!f) {
      f = {
        title: row['Name'] ?? '',
        year: num(row['Year']),
        letterboxdUri: null,
        entries: [],
        want: false,
        liked: false,
      };
      films.set(k, f);
    }
    return f;
  };

  // Рецензии привязываем к записи дневника по фильму и дате просмотра.
  const reviews = new Map<string, string>();
  for (const r of parseCsvObjects(files['reviews.csv'] ?? '')) {
    if (r['Review']) reviews.set(`${key(r['Name'] ?? '', r['Year'] ?? '')}|${r['Watched Date'] ?? ''}`, r['Review']);
  }

  for (const r of parseCsvObjects(files['diary.csv'] ?? '')) {
    const f = film(r);
    const watchedOn = r['Watched Date'] || r['Date'] || null;
    f.entries.push({
      watchedOn,
      rating: num(r['Rating']),
      rewatch: (r['Rewatch'] ?? '').toLowerCase() === 'yes',
      review: reviews.get(`${key(r['Name'] ?? '', r['Year'] ?? '')}|${r['Watched Date'] ?? ''}`) ?? null,
      tags: tags(r['Tags']),
    });
  }

  // Оценка без записи в дневнике — одна запись без даты.
  for (const r of parseCsvObjects(files['ratings.csv'] ?? '')) {
    const f = film(r);
    f.letterboxdUri ??= r['Letterboxd URI'] || null;
    const rating = num(r['Rating']);
    if (f.entries.length === 0) {
      f.entries.push({ watchedOn: null, rating, rewatch: false, review: null, tags: [] });
    } else if (rating != null) {
      // ratings.csv — то, что человек видит на фильме сейчас. Дневник мог остаться без оценки
      // или со старой: переоценка без нового просмотра в дневник не попадает.
      const byDate = [...f.entries].sort((a, b) => (a.watchedOn ?? '').localeCompare(b.watchedOn ?? ''));
      const current = byDate.findLast((e) => e.rating != null) ?? byDate.at(-1)!;
      if (current.rating !== rating) {
        if (current.rating != null) current.ratingThen = current.rating;
        current.rating = rating;
      }
    }
  }

  // Просмотрено без оценки и без дневника.
  for (const r of parseCsvObjects(files['watched.csv'] ?? '')) {
    const f = film(r);
    f.letterboxdUri ??= r['Letterboxd URI'] || null;
    if (f.entries.length === 0) {
      f.entries.push({ watchedOn: null, rating: null, rewatch: false, review: null, tags: [] });
    }
  }

  for (const r of parseCsvObjects(files['watchlist.csv'] ?? '')) {
    const f = film(r);
    f.letterboxdUri ??= r['Letterboxd URI'] || null;
    if (f.entries.length === 0) f.want = true;
  }

  for (const r of parseCsvObjects(files['likes/films.csv'] ?? '')) {
    const f = films.get(key(r['Name'] ?? '', r['Year'] ?? ''));
    if (f) f.liked = true;
  }

  const favorites = (parseCsvObjects(files['profile.csv'] ?? '')[0]?.['Favorite Films'] ?? '').split(',').map((u) => u.trim()).filter(Boolean);
  const byUri = new Map([...films.values()].map((f) => [f.letterboxdUri, f]));
  favorites.slice(0, 4).forEach((uri, i) => {
    const f = byUri.get(uri);
    if (f) f.favorite = i;
  });

  return [...films.values()].filter((f) => f.title);
}
