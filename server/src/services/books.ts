import { isbnOf, sameBook, wordsOf } from '../domain/books.ts';

// Книги ищем сразу в трёх местах: Google Books, Open Library, FantLab. Одну и ту же книгу
// складываем в одну строку: обложку берём у первого, у кого она есть, год у того, кто знает
// первое издание. Молчит один источник, работают остальные.

export type Source = 'google' | 'openlibrary' | 'fantlab';

// Номера одной книги в разных базах: по ним карточка собирается заново при добавлении
export interface BookRefs {
  google?: string;
  openlibrary?: string; // OL45804W
  fantlab?: number;
}

export interface FoundBook {
  refs: BookRefs;
  title: string;
  authors: string[];
  year: number | null;
  pages: number | null;
  cover: string | null;
  overview: string | null;
  lang: string | null;
}

export interface BookSearch {
  items: FoundBook[];
  failed: { source: Source; error: unknown }[];
}

export interface BooksClient {
  search(q: string): Promise<BookSearch>;
  get(refs: BookRefs): Promise<FoundBook | null>;
}

const TIMEOUT = 6_000;
const KEEP = 10 * 60_000; // повтор того же поиска: у Google дневной предел запросов
const KEEP_MAX = 300;
const LIMIT = 20;

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const yearOf = (v: unknown) => {
  const y = Number(String(v ?? '').slice(0, 4));
  return y > 0 && y <= new Date().getFullYear() + 1 ? y : null;
};
const pagesOf = (v: unknown) => {
  const n = num(v);
  return n != null && n <= 10_000 ? Math.round(n) : null;
};
const line = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Описания приходят с HTML (Google) и с BB-метками (FantLab)
export function plainText(s: unknown): string | null {
  const t = String(s ?? '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]*>|\[\/?[a-z*]+(?:=[^\]]*)?\]/gi, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[n]!)
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return t ? t.slice(0, 4000) : null;
}

interface GoogleVolume {
  id: string;
  volumeInfo?: {
    title?: string; authors?: string[]; publishedDate?: string; pageCount?: number; language?: string; description?: string;
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
  };
}
function fromGoogle({ id, volumeInfo: v = {} }: GoogleVolume): FoundBook {
  const img = v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail;
  return {
    refs: { google: id },
    title: line(v.title),
    authors: (v.authors ?? []).map(line),
    year: yearOf(v.publishedDate),
    pages: pagesOf(v.pageCount),
    // «edge=curl» рисует загнутый уголок, http страница в Telegram не покажет
    cover: img ? img.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : null,
    overview: plainText(v.description),
    lang: v.language ?? null,
  };
}

interface OpenLibraryDoc {
  key: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number; number_of_pages_median?: number;
}
function fromOpenLibrary(d: OpenLibraryDoc): FoundBook {
  return {
    refs: { openlibrary: d.key.replace('/works/', '') },
    title: line(d.title),
    authors: (d.author_name ?? []).slice(0, 3).map(line),
    year: yearOf(d.first_publish_year),
    pages: pagesOf(d.number_of_pages_median),
    cover: num(d.cover_i) ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg?default=false` : null,
    overview: null,
    lang: null,
  };
}

// Числа FantLab присылает и строками, и числами
interface FantlabMatch { work_id: number | string; rusname?: string; name?: string; all_autor_rusname?: string; year?: number | string; name_show_im?: string }
const NOT_BOOKS = /стать|рецензи|эссе|интервью|предислови|послеслови|цикл|антологи|журнал|фильм|комикс/i;
function fromFantlab(m: FantlabMatch): FoundBook {
  return {
    refs: { fantlab: Number(m.work_id) },
    title: line(m.rusname) || line(m.name),
    authors: line(m.all_autor_rusname).split(/\s*,\s*/).filter(Boolean),
    year: yearOf(m.year),
    pages: null,
    cover: null, // адрес картинки есть только в карточке произведения
    overview: null,
    lang: 'ru',
  };
}
interface FantlabWork {
  work_id: number | string; work_name?: string; work_name_orig?: string; work_year?: number | string; work_description?: string;
  image?: string | null; authors?: { type?: string; name?: string }[];
}

// Складываем два ответа об одной книге. Первый важнее, второй заполняет пустое.
export function merge(a: FoundBook, b: FoundBook): FoundBook {
  // Google знает год своего издания, остальные год первого
  const first = [a, b].filter((x) => x.year != null && (x.refs.openlibrary || x.refs.fantlab)).map((x) => x.year!);
  return {
    refs: { ...b.refs, ...a.refs },
    title: a.title,
    authors: a.authors.length ? a.authors : b.authors,
    year: first.length ? Math.min(...first) : (a.year ?? b.year),
    pages: a.pages ?? b.pages,
    cover: a.cover ?? b.cover,
    overview: a.overview ?? b.overview,
    lang: a.lang ?? b.lang,
  };
}

// Чем выше книга у каждого источника и чем больше источников её знают, тем она выше у нас.
export function combine(lists: FoundBook[][], q: string): FoundBook[] {
  const out: { b: FoundBook; score: number }[] = [];
  const asked = isbnOf(q) ? [] : wordsOf(q); // номера в названии нет, сверять не с чем
  for (const list of lists) {
    list.forEach((b, i) => {
      if (!b.title) return;
      const text = [...wordsOf(b.title), ...b.authors.flatMap(wordsOf)];
      const hit = asked.length ? asked.filter((w) => text.some((x) => x.startsWith(w) || w.startsWith(x))).length / asked.length : 1;
      const score = 1 / (i + 4) + hit * 0.3 - (b.authors.length ? 0 : 0.3);
      const same = out.find((o) => sameBook(o.b, b));
      if (same) {
        same.b = merge(same.b, b);
        same.score = Math.max(same.score, score) + 0.05;
      } else out.push({ b, score: score + (b.cover ? 0.05 : 0) });
    });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, LIMIT).map((o) => o.b);
}

export function createBooks(googleKey: string | undefined, fetchImpl: typeof fetch = fetch): BooksClient {
  const kept = new Map<string, { at: number; r: BookSearch }>();

  async function get<T>(name: string, url: string, params: Record<string, string>): Promise<T | null> {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const res = await fetchImpl(u, { headers: { accept: 'application/json', 'user-agent': 'reading-diary-app/1.0' }, signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${name} ответил ${res.status}`); // без адреса: в нём ключ
    return (await res.json()) as T;
  }
  // без country Google отвечает отказом серверам, чью страну не определил
  const key = { country: 'US', ...(googleKey ? { key: googleKey } : {}) };

  const find: Record<Source, (q: string) => Promise<FoundBook[]>> = {
    async google(q) {
      const r = await get<{ items?: GoogleVolume[] }>('Google Books', 'https://www.googleapis.com/books/v1/volumes', { q: isbnOf(q) ? `isbn:${isbnOf(q)}` : q, maxResults: '20', printType: 'books', ...key });
      return (r?.items ?? []).map(fromGoogle);
    },
    async openlibrary(q) {
      const r = await get<{ docs?: OpenLibraryDoc[] }>('Open Library', 'https://openlibrary.org/search.json', {
        q: isbnOf(q) ? `isbn:${isbnOf(q)}` : q, limit: '15', lang: 'ru', fields: 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median',
      });
      return (r?.docs ?? []).map(fromOpenLibrary);
    },
    async fantlab(q) {
      if (isbnOf(q)) return []; // по номеру издания не ищет
      const r = await get<FantlabMatch[] | { matches?: FantlabMatch[] }>('FantLab', 'https://api.fantlab.ru/search-works', { q, page: '1', onlymatches: '1' });
      const all = Array.isArray(r) ? r : (r?.matches ?? []);
      return all.filter((m) => !NOT_BOOKS.test(m.name_show_im ?? '')).slice(0, 10).map(fromFantlab);
    },
  };

  return {
    async search(q) {
      const k = q.trim().toLowerCase();
      const old = kept.get(k);
      if (old && Date.now() - old.at < KEEP) return old.r;
      const names = Object.keys(find) as Source[];
      const got = await Promise.allSettled(names.map((n) => find[n](q)));
      const r: BookSearch = {
        items: combine(got.map((x) => (x.status === 'fulfilled' ? x.value : [])), q),
        failed: got.flatMap((x, i) => (x.status === 'rejected' ? [{ source: names[i]!, error: x.reason as unknown }] : [])),
      };
      if (!r.failed.length) {
        kept.set(k, { at: Date.now(), r });
        if (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
      }
      return r;
    },

    // Данные для каталога берём у источников сами: он общий, присланному с телефона названию верить нельзя.
    async get(refs) {
      const got = await Promise.allSettled([
        refs.google ? get<GoogleVolume>('Google Books', `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(refs.google)}`, key).then((v) => v && fromGoogle(v)) : null,
        refs.openlibrary ? find.openlibrary(`key:/works/${refs.openlibrary}`).then((l) => l.find((b) => b.refs.openlibrary === refs.openlibrary) ?? null) : null,
        refs.fantlab
          ? get<FantlabWork>('FantLab', `https://api.fantlab.ru/work/${refs.fantlab}`, {}).then((w): FoundBook | null => w && {
              refs: { fantlab: refs.fantlab },
              title: line(w.work_name) || line(w.work_name_orig),
              authors: (w.authors ?? []).filter((a) => !a.type || a.type === 'autor').map((a) => line(a.name)).filter(Boolean),
              year: yearOf(w.work_year),
              pages: null,
              cover: w.image ? new URL(w.image, 'https://fantlab.ru').href.replace(/^http:/, 'https:') : null,
              overview: plainText(w.work_description),
              lang: 'ru',
            })
          : null,
      ]);
      const ok = got.flatMap((x) => (x.status === 'fulfilled' && x.value?.title ? [x.value] : []));
      if (!ok.length) {
        const bad = got.find((x) => x.status === 'rejected');
        if (bad) throw bad.reason;
        return null;
      }
      // номера прислал телефон: чужую книгу к этой не приклеиваем
      return ok.slice(1).filter((b) => sameBook(ok[0]!, b)).reduce(merge, ok[0]!);
    },
  };
}

// Ссылки на источники: Open Library и FantLab просят их ставить
export function bookSources(refs: { googleBooksId: string | null; openLibraryId: string | null; fantlabId: number | null }) {
  return [
    refs.googleBooksId && { name: 'Google Books', url: `https://books.google.com/books?id=${encodeURIComponent(refs.googleBooksId)}` },
    refs.openLibraryId && { name: 'Open Library', url: `https://openlibrary.org/works/${refs.openLibraryId}` },
    refs.fantlabId && { name: 'FantLab', url: `https://fantlab.ru/work${refs.fantlabId}` },
  ].filter((x) => !!x);
}
