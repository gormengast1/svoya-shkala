import { parseCsvObjects } from './csv.ts';

// Экспорт Goodreads (My Books → Import and export → Export Library) — один CSV.

export type ShelfStatus = 'read' | 'reading' | 'want';

export interface ImportedBook {
  title: string;
  author: string;
  isbn13: string | null;
  isbn: string | null;
  year: number | null; // год первой публикации, если есть
  pages: number | null;
  rating: number | null; // 1…5, 0 в Goodreads = без оценки
  status: ShelfStatus;
  dateRead: string | null; // YYYY-MM-DD
  dateAdded: string | null;
  review: string | null;
  shelves: string[]; // свои полки, кроме системных
  readCount: number;
}

// Goodreads пишет ISBN как ="0451524934"
function cleanIsbn(v: string | undefined): string | null {
  const s = (v ?? '').replace(/[="\s]/g, '');
  return s.length >= 10 ? s : null;
}

// Даты в экспорте: 2024/11/03
function cleanDate(v: string | undefined): string | null {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(v ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function int(v: string | undefined): number | null {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const SYSTEM_SHELVES = new Set(['read', 'currently-reading', 'to-read']);

export function parseGoodreads(csv: string): ImportedBook[] {
  return parseCsvObjects(csv)
    .filter((r) => r['Title'])
    .map((r) => {
      const exclusive = r['Exclusive Shelf'] ?? 'read';
      const status: ShelfStatus = exclusive === 'currently-reading' ? 'reading' : exclusive === 'to-read' ? 'want' : 'read';
      return {
        title: r['Title']!,
        author: r['Author'] ?? '',
        isbn13: cleanIsbn(r['ISBN13']),
        isbn: cleanIsbn(r['ISBN']),
        year: int(r['Original Publication Year']) ?? int(r['Year Published']),
        pages: int(r['Number of Pages']),
        rating: int(r['My Rating']),
        status,
        dateRead: cleanDate(r['Date Read']),
        dateAdded: cleanDate(r['Date Added']),
        review: r['My Review'] || null,
        shelves: (r['Bookshelves'] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s && !SYSTEM_SHELVES.has(s)),
        readCount: int(r['Read Count']) ?? (status === 'read' ? 1 : 0),
      };
    });
}
