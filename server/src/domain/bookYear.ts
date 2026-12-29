// Книги в итогах года: дочитанные книги, без базы и сети. Фильмы считает recap.ts, числа не смешиваем.

export interface BookEntry {
  workId: string;
  title: string;
  poster: string | null;
  directors: string[] | null; // авторы
  pages: number | null; // в своём издании, если человек его указал
  watchedOn: string; // YYYY-MM-DD, когда дочитал
  rating: number | null;
}

export type YearBook = { id: string } & Pick<BookEntry, 'title' | 'poster' | 'directors' | 'pages' | 'rating'>;

export interface BookYear {
  books: YearBook[]; // разные книги, сначала с лучшей оценкой
  pages: number;
  noPages: number; // у скольких число страниц неизвестно
  average: number | null;
  goal: number | null;
  thickest: string | null;
  thinnest: string | null;
  authors: { name: string; ids: string[] }[]; // от двух книг за год
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// rows — записи года по порядку. Перечитал в том же году: книга одна, оценка последняя
export function bookYear(rows: BookEntry[], goal: number | null = null): BookYear | null {
  if (!rows.length) return null;
  const by = new Map<string, YearBook>();
  for (const { workId, watchedOn: _, ...b } of rows) {
    const was = by.get(workId);
    by.set(workId, { id: workId, ...b, rating: b.rating ?? was?.rating ?? null });
  }
  const books = [...by.values()].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  const known = books.filter((b) => b.pages).sort((a, b) => b.pages! - a.pages!);
  const authors = new Map<string, YearBook[]>();
  for (const b of books) for (const a of new Set(b.directors ?? [])) authors.set(a, [...(authors.get(a) ?? []), b]);
  const liking = (list: YearBook[]) => mean(list.flatMap((b) => b.rating ?? [])) ?? 0;
  const apart = known.length > 1 && known[0]!.pages !== known.at(-1)!.pages;
  return {
    books,
    pages: known.reduce((n, b) => n + b.pages!, 0),
    noPages: books.length - known.length,
    average: mean(books.flatMap((b) => b.rating ?? [])),
    goal,
    thickest: apart ? known[0]!.id : null,
    thinnest: apart ? known.at(-1)!.id : null,
    authors: [...authors]
      .filter(([, list]) => list.length > 1)
      .sort(([, a], [, b]) => b.length - a.length || liking(b) - liking(a))
      .slice(0, 5)
      .map(([name, list]) => ({ name, ids: list.map((b) => b.id) })),
  };
}
