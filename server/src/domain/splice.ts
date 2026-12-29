// «Склейка»: у соседних фильмов общий режиссёр, актёр, сценарист, оператор или композитор.
// Фильм один раз за партию, человек склеивает не больше трёх раз.

export const SPLICE_USES = 3;
export const SPLICE_DAYS = 3; // столько ждём ход, потом партия закрывается сама
export const SPLICE_JOBS = ['cast', 'director', 'writer', 'camera', 'music'] as const;
export type SpliceJob = (typeof SPLICE_JOBS)[number];
export interface SplicePerson { id: number; ru: string; en: string; job: SpliceJob }
export interface SpliceFilm { id: number; ru: string; en: string; year: number | null; poster: string | null; people: SplicePerson[] }

const CREW: Record<string, SpliceJob> = {
  Director: 'director', 'Co-Director': 'director', Screenplay: 'writer', Writer: 'writer', Story: 'writer', 'Director of Photography': 'camera', 'Original Music Composer': 'music', Music: 'music',
};
interface Credits { credits?: { cast?: { id: number; name?: string }[]; crew?: { id: number; name?: string; job?: string }[] } }

// Один человек один раз: режиссёр, снявшийся у себя, остаётся режиссёром
export function peopleOf(ru: Credits, en: Credits): SplicePerson[] {
  const latin = new Map([...(en.credits?.crew ?? []), ...(en.credits?.cast ?? [])].map((p) => [p.id, p.name]));
  const by = new Map<number, SplicePerson>();
  const add = (p: { id: number; name?: string }, job: SpliceJob) => p.name && !by.has(p.id) && by.set(p.id, { id: p.id, ru: p.name, en: latin.get(p.id) ?? p.name, job });
  const crew = ru.credits?.crew ?? [];
  for (const job of ['director', 'writer', 'camera', 'music'] as const) for (const p of crew) if (CREW[p.job ?? ''] === job) add(p, job);
  for (const p of (ru.credits?.cast ?? []).slice(0, 80)) add(p, 'cast');
  return [...by.values()];
}

// Сколько раз кто уже склеивал
export function usesOf(via: readonly (number | null)[]): Map<number, number> {
  const uses = new Map<number, number>();
  for (const id of via) if (id != null) uses.set(id, (uses.get(id) ?? 0) + 1);
  return uses;
}

export type Glue = { ok: true; via: number } | { ok: false; why: 'none' | 'used' };
// Общих людей несколько: засчитываем того, кого склеивали реже
export function glue(last: SpliceFilm, next: SpliceFilm, uses: Map<number, number>): Glue {
  const has = new Set(next.people.map((p) => p.id));
  const common = last.people.filter((p) => has.has(p.id));
  if (!common.length) return { ok: false, why: 'none' };
  const free = common.filter((p) => (uses.get(p.id) ?? 0) < SPLICE_USES);
  if (!free.length) return { ok: false, why: 'used' };
  return { ok: true, via: free.reduce((a, b) => ((uses.get(b.id) ?? 0) < (uses.get(a.id) ?? 0) ? b : a)).id };
}
