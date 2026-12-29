// Подробности фильма и человека из ответов TMDB: берём только то, что показываем.
// Поля необязательные: у редких фильмов TMDB не присылает половину.

export interface TmdbFilm { tmdbId: number; title: string; year: number | null; poster: string | null }
export interface FilmFacts {
  tagline: string | null;
  trailer: string | null; // номер ролика на YouTube
  cast: { id: number; name: string; role: string | null; photo: string | null }[];
  crew: { job: Job; people: { id: number; name: string }[] }[];
  studios: string[];
  original: string | null; // язык оригинала, код
  spoken: string[];
  titles: string[];
  releases: { country: string; date: string; age: string | null }[];
  budget: number | null;
  revenue: number | null;
  watch: { country: string; link: string; on: { name: string; logo: string | null; how: ('sub' | 'free' | 'rent' | 'buy')[] }[] } | null;
  similar: TmdbFilm[];
  collection: { id: number; name: string; films: TmdbFilm[] } | null;
  imdb: string | null;
}
export interface PersonFacts {
  name: string; photo: string | null; born: string | null; died: string | null; place: string | null; bio: string | null;
  jobs: { job: Job | 'cast'; films: (TmdbFilm & { role: string | null })[] }[];
}

export const JOBS = ['creator', 'director', 'writer', 'producer', 'camera', 'editor', 'music', 'design', 'costume', 'sound', 'effects'] as const;
export type Job = (typeof JOBS)[number];
const JOB: Record<string, Job> = {
  Creator: 'creator', Director: 'director', 'Co-Director': 'director',
  Screenplay: 'writer', Writer: 'writer', Story: 'writer', Novel: 'writer', Author: 'writer', Characters: 'writer',
  Producer: 'producer', 'Executive Producer': 'producer',
  'Director of Photography': 'camera', Editor: 'editor', 'Original Music Composer': 'music', Music: 'music',
  'Production Design': 'design', 'Art Direction': 'design', 'Costume Design': 'costume',
  'Sound Designer': 'sound', 'Sound Re-Recording Mixer': 'sound', 'Visual Effects Supervisor': 'effects',
};

// Где показываем кинотеатры и сервисы: сначала дом, потом соседи
export const HOME_COUNTRIES = ['UZ', 'KZ', 'RU', 'US'];

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const list = (x: unknown): M[] => (Array.isArray(x) ? x.filter((v) => v && typeof v === 'object') : []);
const text = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
const yearOf = (d: unknown) => (/^\d{4}/.test(String(d ?? '')) ? Number(String(d).slice(0, 4)) : null);
const uniq = <T>(xs: T[]) => [...new Set(xs)];
export const filmOf = (m: M): TmdbFilm => ({ tmdbId: m.id, title: text(m.title) ?? text(m.original_title) ?? '', year: yearOf(m.release_date), poster: text(m.poster_path) });

function crewOf(raw: unknown) {
  const by = new Map<Job, Map<number, string>>();
  for (const c of list(raw)) {
    const job = JOB[c.job];
    if (!job || !c.name) continue;
    if (!by.has(job)) by.set(job, new Map());
    by.get(job)!.set(c.id, c.name);
  }
  return JOBS.flatMap((job) => (by.has(job) ? [{ job, people: [...by.get(job)!].slice(0, 8).map(([id, name]) => ({ id, name })) }] : []));
}

// Ролик: сначала трейлер на языке приложения, потом официальный, потом любой
function trailerOf(videos: unknown, lang: string): string | null {
  const score = (v: M) => (v.type === 'Trailer' ? 4 : 0) + (v.iso_639_1 === lang ? 2 : 0) + (v.official ? 1 : 0);
  const found = list(videos).filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(String(v.key)) && (v.type === 'Trailer' || v.type === 'Teaser')).sort((a, b) => score(b) - score(a));
  return found[0]?.key ?? null;
}

// Премьеры: в кино (3), ограниченно (2), фестиваль (1), цифра (4). По стране одна, самая ранняя в прокате
function releasesOf(raw: unknown, own: string[]) {
  const order = [...HOME_COUNTRIES, ...own, 'GB', 'FR', 'DE', 'JP'];
  return list(raw)
    .flatMap((c) => {
      const all = list(c.release_dates).filter((r) => text(r.release_date)).sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)));
      const r = all.find((x) => x.type === 3 || x.type === 2) ?? all[0];
      return r ? [{ country: String(c.iso_3166_1), date: String(r.release_date).slice(0, 10), age: text(all.find((x) => text(x.certification))?.certification) }] : [];
    })
    .filter((r) => order.includes(r.country))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function watchOf(raw: M | undefined): FilmFacts['watch'] {
  const country = HOME_COUNTRIES.find((c) => raw?.[c]);
  if (!country) return null;
  const r = raw![country] as M;
  const on = new Map<string, NonNullable<FilmFacts['watch']>['on'][number]>();
  for (const [kind, how] of [['flatrate', 'sub'], ['free', 'free'], ['ads', 'free'], ['rent', 'rent'], ['buy', 'buy']] as const) {
    for (const p of list(r[kind])) {
      const name = text(p.provider_name);
      if (!name) continue;
      const x = on.get(name) ?? { name, logo: text(p.logo_path), how: [] };
      if (!x.how.includes(how)) x.how.push(how);
      on.set(name, x);
    }
  }
  const link = text(r.link);
  return on.size && link?.startsWith('https://') ? { country, link, on: [...on.values()].slice(0, 12) } : null;
}

// У сериала те же сведения лежат под другими именами
export function tvAsMovie(m: M): M {
  const named = (x: M) => ({ ...x, title: x.name, original_title: x.original_name, release_date: x.first_air_date });
  return {
    ...named(m),
    alternative_titles: { titles: m.alternative_titles?.results },
    recommendations: { results: list(m.recommendations?.results).map(named) },
    production_companies: list(m.networks).length ? m.networks : m.production_companies,
    credits: { ...m.credits, crew: [...list(m.created_by).map((p) => ({ ...p, job: 'Creator' })), ...list(m.credits?.crew)] },
  };
}

export function filmFacts(m: M, lang: string, parts?: M | null): FilmFacts {
  const own = list(m.production_countries).map((c) => String(c.iso_3166_1));
  const names = [text(m.title), text(m.original_title)];
  const films = list(parts?.parts).map(filmOf).filter((f) => f.title).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  return {
    tagline: text(m.tagline),
    trailer: trailerOf(m.videos?.results, lang),
    cast: list(m.credits?.cast).filter((c) => text(c.name)).slice(0, 40).map((c) => ({ id: c.id, name: c.name, role: text(c.character), photo: text(c.profile_path) })),
    crew: crewOf(m.credits?.crew),
    studios: list(m.production_companies).flatMap((c) => text(c.name) ?? []).slice(0, 8),
    original: text(m.original_language),
    spoken: uniq(list(m.spoken_languages).flatMap((l) => text(l.iso_639_1) ?? [])),
    titles: uniq(list(m.alternative_titles?.titles).flatMap((t) => text(t.title) ?? [])).filter((t) => !names.includes(t)).slice(0, 12),
    releases: releasesOf(m.release_dates?.results, own),
    budget: m.budget > 0 ? m.budget : null,
    revenue: m.revenue > 0 ? m.revenue : null,
    watch: watchOf(m['watch/providers']?.results),
    similar: list(m.recommendations?.results).map(filmOf).filter((f) => f.title && f.poster).slice(0, 20),
    collection: films.length > 1 && text(parts?.name) ? { id: parts!.id, name: parts!.name, films } : null,
    imdb: /^tt\d+$/.test(String(m.external_ids?.imdb_id)) ? m.external_ids.imdb_id : null,
  };
}

export function personFacts(p: M): PersonFacts {
  const jobs = new Map<Job | 'cast', Map<number, TmdbFilm & { role: string | null; fame: number }>>();
  const add = (job: Job | 'cast', c: M, role: string | null) => {
    if (c.adult || !text(c.title)) return;
    if (!jobs.has(job)) jobs.set(job, new Map());
    if (!jobs.get(job)!.has(c.id)) jobs.get(job)!.set(c.id, { ...filmOf(c), role, fame: c.popularity ?? 0 });
  };
  for (const c of list(p.movie_credits?.cast)) add('cast', c, text(c.character));
  for (const c of list(p.movie_credits?.crew)) if (JOB[c.job]) add(JOB[c.job]!, c, null);
  // главное занятие первым: у режиссёра фильмы, где он снялся в эпизоде, не должны идти раньше
  const main = { Directing: 'director', Writing: 'writer', Production: 'producer', Camera: 'camera', Editing: 'editor', Sound: 'music', Art: 'design', Acting: 'cast' }[String(p.known_for_department)];
  const bio = text(p.biography) ?? text(list(p.translations?.translations).find((t) => t.iso_639_1 === 'en')?.data?.biography);
  return {
    name: text(p.name) ?? '', photo: text(p.profile_path), born: text(p.birthday), died: text(p.deathday), place: text(p.place_of_birth), bio,
    jobs: [...jobs]
      .sort(([a, x], [b, y]) => Number(b === main) - Number(a === main) || y.size - x.size)
      .map(([job, films]) => ({ job, films: [...films.values()].sort((a, b) => (b.year ?? 9999) - (a.year ?? 9999) || b.fame - a.fame).slice(0, 200).map(({ fame: _, ...f }) => f) })),
  };
}
