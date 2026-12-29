import { sameBook } from './books.ts';

// Книга и фильм по ней. Связь берём только из Wikidata («снято по», P144): по похожему названию не угадываем,
// у разных книг и фильмов они совпадают слишком часто.

export interface WikiBook { ru: string | null; en: string | null; authorsRu: string[]; authorsEn: string[]; year: number | null; openlibrary: string | null }

type Cell = { value?: string } | undefined;
export type WikiRow = Record<string, Cell>;

const text = (c: Cell) => c?.value?.trim() || null;
const names = (c: Cell) => [...new Set((c?.value ?? '').split('|').map((x) => x.trim()).filter(Boolean))];
const olWork = (c: Cell) => (/^OL\d{1,12}W$/.test(c?.value ?? '') ? c!.value! : null);

function bookOf(r: WikiRow): WikiBook {
  const year = Number(text(r.year));
  return { ru: text(r.ru), en: text(r.en), authorsRu: names(r.au), authorsEn: names(r.aue), year: Number.isInteger(year) && year > 0 ? year : null, openlibrary: olWork(r.ol) };
}

// У одной книги бывает несколько номеров Open Library, тогда строк тоже несколько
export function booksFrom(rows: WikiRow[]): WikiBook[] {
  const by = new Map<string, WikiBook>();
  for (const r of rows) {
    const id = text(r.b);
    const b = bookOf(r);
    if (!id || !(b.ru || b.en)) continue;
    const old = by.get(id);
    if (!old) by.set(id, b);
    else old.openlibrary ??= b.openlibrary;
  }
  return [...by.values()];
}

// Названия и авторы на двух языках: сверяем каждое, книга у нас могла появиться на любом
export function isBook(wiki: WikiBook, ours: { title: string; authors: string[]; openlibrary?: string | null }): boolean {
  if (wiki.openlibrary && wiki.openlibrary === ours.openlibrary) return true;
  const authors = [...wiki.authorsRu, ...wiki.authorsEn];
  if (!authors.length || !ours.authors.length) return false;
  return [wiki.ru, wiki.en].some((title) => !!title && sameBook({ title, authors }, ours));
}

// Номера фильмов в TMDB: только тех строк, где книга точно наша
export function filmsFrom(rows: WikiRow[], ours: { title: string; authors: string[]; openlibrary: string | null }): number[] {
  const ids = rows.filter((r) => isBook(bookOf(r), ours)).map((r) => Number(text(r.tmdb)));
  return [...new Set(ids)].filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31);
}

// Варианты названия для точного поиска: без подзаголовка и с «е» вместо «ё»
export function titleForms(title: string): string[] {
  const short = title.split(/[:([]|\. /)[0]!.trim();
  return [...new Set([title.trim(), short].flatMap((t) => [t, t.replace(/ё/g, 'е').replace(/Ё/g, 'Е')]))].filter((t) => t.length > 0 && t.length <= 200);
}
