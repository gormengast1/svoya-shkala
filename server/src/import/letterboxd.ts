import { parseCsvObjects } from './csv.ts';

// Экспорт Letterboxd (Settings → Data → Export) — ZIP с CSV.
// Берём diary.csv (просмотры с датами), reviews.csv (тексты), ratings.csv и watched.csv
// (фильмы без записи в дневнике), watchlist.csv (→ «Хочу»).

export interface ImportedEntry {
  watchedOn: string | null; // YYYY-MM-DD или null, если дата неизвестна
  rating: number | null;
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
}

export type LetterboxdFiles = Partial<
  Record<'diary.csv' | 'reviews.csv' | 'ratings.csv' | 'watched.csv' | 'watchlist.csv', string>
>;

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
    } else if (rating != null && f.entries.every((e) => e.rating == null)) {
      // в дневнике просмотр без оценки, а оценка стоит на фильме — отдаём её последнему просмотру
      const last = [...f.entries].sort((a, b) => (a.watchedOn ?? '').localeCompare(b.watchedOn ?? '')).at(-1)!;
      last.rating = rating;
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

  return [...films.values()].filter((f) => f.title);
}
