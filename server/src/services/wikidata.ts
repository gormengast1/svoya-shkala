import { booksFrom, filmsFrom, titleForms, type WikiBook, type WikiRow } from '../domain/adapted.ts';

// Wikidata: какая книга стоит за фильмом и какие фильмы сняты по книге. Бесплатно, ключа нет, данные CC0.
// P4947 номер фильма в TMDB, P144 «снято по», P50 автор, P648 номер в Open Library, P577 дата выхода.
const URL_ = 'https://query.wikidata.org/sparql';
const TIMEOUT = 9_000;

export interface Wiki {
  booksOf(tmdbId: number): Promise<WikiBook[]>;
  filmsOf(book: { title: string; authors: string[]; openlibrary: string | null }): Promise<number[]>;
}

const str = (s: string) => JSON.stringify(s); // в SPARQL те же правила для кавычек и косой черты
// имя без языка («mul») Wikidata ставит людям и книгам, которые везде пишутся одинаково
const LABELS = `
  OPTIONAL { ?b rdfs:label ?r. FILTER(LANG(?r) = "ru") }
  OPTIONAL { ?b rdfs:label ?e. FILTER(LANG(?e) IN ("en", "mul")) }
  ?b wdt:P50 ?a.
  OPTIONAL { ?a rdfs:label ?ar. FILTER(LANG(?ar) = "ru") }
  OPTIONAL { ?a rdfs:label ?ae. FILTER(LANG(?ae) IN ("en", "mul")) }
  OPTIONAL { ?b wdt:P648 ?ol. }`;
const NAMES = '(SAMPLE(?r) AS ?ru) (SAMPLE(?e) AS ?en) (GROUP_CONCAT(DISTINCT ?ar; separator="|") AS ?au) (GROUP_CONCAT(DISTINCT ?ae; separator="|") AS ?aue)';

export function createWiki(fetchImpl: typeof fetch = fetch): Wiki {
  async function ask(query: string): Promise<WikiRow[]> {
    const res = await fetchImpl(URL_, {
      method: 'POST',
      headers: { accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'reading-diary-app/1.0 (film and book diary)' },
      body: new URLSearchParams({ query }).toString(),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`Wikidata ответила ${res.status}`);
    return ((await res.json()) as { results?: { bindings?: WikiRow[] } }).results?.bindings ?? [];
  }
  return {
    // Автор обязателен: так отсеиваем фильмы «по игре» и «по другому фильму». Статьи (Q191067) книгами не считаем
    booksOf: async (tmdbId) =>
      booksFrom(await ask(`SELECT ?b ?ol ${NAMES} (MIN(YEAR(?d)) AS ?year) WHERE {
  ?f wdt:P4947 ${str(String(tmdbId))}; wdt:P144 ?b.
  FILTER NOT EXISTS { ?b wdt:P31 wd:Q191067 }${LABELS}
  OPTIONAL { ?b wdt:P577 ?d. }
} GROUP BY ?b ?ol LIMIT 20`)),
    async filmsOf(book) {
      const names = titleForms(book.title).flatMap((t) => ['ru', 'en', 'mul'].map((l) => `${str(t)}@${l}`)).join(' ');
      const byNumber = book.openlibrary ? `{ ?b wdt:P648 ${str(book.openlibrary)}. } UNION ` : '';
      return filmsFrom(await ask(`SELECT ?b ?ol ?tmdb ${NAMES} WHERE {
  { SELECT DISTINCT ?b WHERE { ${byNumber}{ VALUES ?l { ${names} } ?b rdfs:label|skos:altLabel ?l. } } }
  ?f wdt:P144 ?b; wdt:P4947 ?tmdb.${LABELS}
} GROUP BY ?b ?ol ?tmdb LIMIT 100`), book);
    },
  };
}
