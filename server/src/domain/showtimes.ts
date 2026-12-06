// Общий формат сеанса и адаптеры источников расписания (docs/showtimes-sources.md).
// Источник подключается только с разрешения кинотеатра или платформы.

export interface Showtime {
  source: string; // 'kinoplan:magic-cinema'
  sourceId: string;
  cinema: string;
  hall: string | null;
  startsAt: string; // ISO с часовым поясом
  title: string;
  year: number | null;
  format: string | null; // 2D / 3D / IMAX
  lang: string | null; // язык озвучки или субтитров, если источник знает
  priceFrom: number | null; // сум
  freeSeats: number | null;
  buyUrl: string | null;
  ageRating: string | null;
}

type Any = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && !Number.isNaN(+v) ? +v : null);
const titleOf = (v: unknown): string | null => (v && typeof v === 'object' ? str((v as Any).title) ?? str((v as Any).name) : str(v));

/** Цена из объекта Киноплана: берём минимальное из известных полей, копейки/тийины не учитываем. */
function priceOf(p: unknown): number | null {
  if (p == null) return null;
  if (typeof p !== 'object') return num(p);
  const o = p as Any;
  const cands = ['min', 'from', 'value', 'price', 'base', 'max'].map((k) => num(o[k])).filter((x): x is number => x != null && x > 0);
  return cands.length ? Math.min(...cands) : null;
}

/** Ответ Киноплана `release/playbill` → сеансы. Поля сеанса: id, start_date_time, hall, formats, price, free_places_count. */
export function fromKinoplanPlaybill(json: unknown, cinema: string, buyBase: string | null = null): Showtime[] {
  const out: Showtime[] = [];
  const releases = (json as Any)?.releases;
  if (!Array.isArray(releases)) return out;
  for (const r of releases as Any[]) {
    const title = str(r.title);
    if (!title || !Array.isArray(r.seances)) continue;
    for (const s of r.seances as Any[]) {
      const startsAt = str(s.start_date_time);
      const id = str(s.id) ?? (num(s.id) != null ? String(s.id) : null);
      if (!startsAt || !id || Number.isNaN(Date.parse(startsAt))) continue;
      const formats = Array.isArray(s.formats) ? (s.formats as unknown[]).map(titleOf).filter(Boolean) : [];
      out.push({
        source: `kinoplan:${cinema.toLowerCase().replace(/\s+/g, '-')}`,
        sourceId: id,
        cinema,
        hall: titleOf(s.hall),
        startsAt,
        title,
        year: num(r.year),
        format: (formats[0] as string | undefined) ?? null,
        lang: titleOf(s.voiceover) ?? titleOf(s.subtitles),
        priceFrom: priceOf(s.price),
        freeSeats: num(s.free_places_count),
        buyUrl: s.is_allowed_online_sale === true && buyBase ? `${buyBase}?seance=${encodeURIComponent(id)}` : buyBase,
        ageRating: str(r.age_rating),
      });
    }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
