import { LIST_FILMS, LIST_NOTE, LIST_TITLE } from '../domain/lists.ts';
import { parseCsv, parseCsvObjects } from './csv.ts';

// Экспорт Letterboxd (Settings → Data → Export) — ZIP с CSV.
// Берём diary.csv (просмотры с датами), reviews.csv (тексты), ratings.csv и watched.csv
// (фильмы без записи в дневнике), watchlist.csv (→ «Хочу»), likes/films.csv (→ «Нравится»).
// lists/*.csv — свои списки, по файлу на список.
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
  lists?: { key: string; at: number; note: string | null }[]; // в каких списках стоит и каким по счёту
}

export interface ImportedList {
  key: string; // адрес списка в Letterboxd: по нему узнаём список при повторном переносе
  title: string;
  note: string | null;
  cut: number; // столько фильмов не поместилось
}
interface ListFile extends ImportedList {
  films: { title: string; year: string; note: string | null }[];
}

export type LetterboxdFiles = Partial<
  Record<'diary.csv' | 'reviews.csv' | 'ratings.csv' | 'watched.csv' | 'watchlist.csv' | 'likes/films.csv' | 'profile.csv', string>
>;

const WANTED = ['diary.csv', 'reviews.csv', 'ratings.csv', 'watched.csv', 'watchlist.csv', 'likes/films.csv', 'profile.csv'] as const;

// Что вообще стоит распаковывать; точный путь проверит pickLetterboxdFiles
export const isLetterboxdFile = (path: string) =>
  !/(^|\/)(__MACOSX|deleted|orphaned)\//.test(path) && (WANTED.some((name) => path === name || path.endsWith(`/${name}`)) || /(^|\/)lists\/[^/]+\.csv$/.test(path));

// Нужные файлы по точному пути: в deleted/ и orphaned/ лежат одноимённые CSV, их брать нельзя.
// Если архив перепаковали вместе с папкой, отбрасываем эту общую папку.
function prefixOf(entries: Record<string, string>): string {
  const paths = Object.keys(entries).filter((p) => !p.startsWith('__MACOSX/'));
  const root = paths.find((p) => /^[^/]+\/(diary|watched)\.csv$/.test(p) && !/^(deleted|orphaned|likes|lists)\//.test(p));
  return paths.includes('diary.csv') || paths.includes('watched.csv') || !root ? '' : root.slice(0, root.indexOf('/') + 1);
}

export function pickLetterboxdFiles(entries: Record<string, string>): LetterboxdFiles {
  const prefix = prefixOf(entries);
  const files: LetterboxdFiles = {};
  for (const name of WANTED) {
    const text = entries[prefix + name];
    if (text !== undefined) files[name] = text;
  }
  return files;
}

// Описания в Letterboxd бывают с разметкой: <i>, <a href>. Нам нужен только текст
const plain = (s: string | undefined) => (s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, x: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[x]!).trim();
// по знакам, а не по половинкам эмодзи
const cut = (s: string, max: number) => ([...s].length > max ? `${[...s].slice(0, max - 1).join('').trimEnd()}…` : s);

// Файл списка: сверху строка о самом списке (Date, Name, Tags, URL, Description), ниже фильмы
// (Position, Name, Year, URL, Description). Места колонок берём из их заголовков.
export function parseLetterboxdLists(entries: Record<string, string>): ListFile[] {
  const dir = `${prefixOf(entries)}lists/`;
  const out: ListFile[] = [];
  for (const [path, text] of Object.entries(entries)) {
    if (!path.startsWith(dir) || !/^[^/]+\.csv$/.test(path.slice(dir.length))) continue;
    const rows = parseCsv(text).map((r) => r.map((c) => c.trim()));
    const films = rows.findIndex((r) => r.includes('Position') && r.includes('Name'));
    if (films < 0) continue;
    const about = rows.slice(0, films).findIndex((r) => r.includes('Name'));
    const as = (head: string[], r: string[] | undefined) => Object.fromEntries(head.map((h, i) => [h, r?.[i] ?? '']));
    const info: Record<string, string> = about < 0 || about + 1 >= films ? {} : as(rows[about]!, rows[about + 1]);
    const items = rows.slice(films + 1).map((r) => as(rows[films]!, r)).filter((r) => r['Name']).sort((a, b) => Number(a['Position']) - Number(b['Position']));
    const title = info['Name'] || path.slice(dir.length, -4).replace(/-/g, ' ');
    out.push({
      key: info['URL'] || path.slice(dir.length),
      title: cut(title, LIST_TITLE),
      note: cut(plain(info['Description']), LIST_NOTE) || null,
      cut: Math.max(0, items.length - LIST_FILMS),
      films: items.slice(0, LIST_FILMS).map((r) => ({ title: r['Name']!, year: r['Year'] ?? '', note: cut(plain(r['Description']), LIST_NOTE) || null })),
    });
  }
  return out;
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

export function parseLetterboxd(files: LetterboxdFiles, lists: ListFile[] = []): ImportedFilm[] {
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

  // Фильм из списка может быть ещё не просмотрен: тогда он только в списке, без записи
  for (const l of lists) {
    l.films.forEach((x, at) => (film({ Name: x.title, Year: x.year }).lists ??= []).push({ key: l.key, at, note: x.note }));
  }

  const favorites = (parseCsvObjects(files['profile.csv'] ?? '')[0]?.['Favorite Films'] ?? '').split(',').map((u) => u.trim()).filter(Boolean);
  const byUri = new Map([...films.values()].map((f) => [f.letterboxdUri, f]));
  favorites.slice(0, 4).forEach((uri, i) => {
    const f = byUri.get(uri);
    if (f) f.favorite = i;
  });

  return [...films.values()].filter((f) => f.title);
}
