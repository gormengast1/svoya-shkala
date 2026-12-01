import type { Candidate } from '../import/matching.ts';

// Книги: Google Books — основной источник, Open Library — запасной (и страна автора).

export interface BookHit extends Candidate {
  authors: string[];
  pages: number | null;
  isbn13: string | null;
  lang: string | null;
}

export function createBooks(googleKey: string | undefined, fetchImpl: typeof fetch = fetch) {
  async function google(q: string): Promise<BookHit[]> {
    const url = new URL('https://www.googleapis.com/books/v1/volumes');
    url.searchParams.set('q', q);
    url.searchParams.set('maxResults', '10');
    if (googleKey) url.searchParams.set('key', googleKey);
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`Google Books ${res.status}`);
    const data = (await res.json()) as { items?: { id: string; volumeInfo: Record<string, unknown> }[] };
    return (data.items ?? []).map(({ id, volumeInfo: v }) => {
      const ids = (v['industryIdentifiers'] as { type: string; identifier: string }[] | undefined) ?? [];
      const published = String(v['publishedDate'] ?? '');
      return {
        id,
        title: String(v['title'] ?? ''),
        year: published ? Number(published.slice(0, 4)) || null : null,
        authors: (v['authors'] as string[] | undefined) ?? [],
        pages: (v['pageCount'] as number | undefined) ?? null,
        isbn13: ids.find((i) => i.type === 'ISBN_13')?.identifier ?? null,
        lang: (v['language'] as string | undefined) ?? null,
      };
    });
  }

  return {
    byIsbn: (isbn: string) => google(`isbn:${isbn}`),
    search: (title: string, author?: string) => google(author ? `intitle:${title} inauthor:${author}` : title),
  };
}
