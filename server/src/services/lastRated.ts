import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import type { PeerWork } from '../domain/peers.ts';
import type { ScaleKind } from './scaleStore.ts';

// Последняя оценка каждой работы. Правило то же, что у шкалы (scaleStore.recomputeScale):
// иначе столбик скажет «12 фильмов», а в ряду под ним их будет 11.
export async function lastRated(db: Db, userId: string, kind: ScaleKind): Promise<PeerWork[]> {
  const kinds = kind === 'book' ? sql`('book')` : sql`('film','series')`;
  const r = await db.execute<{
    id: string; title: string; year: number | null; poster: string | null; rating2: number;
    genres: string[] | null; directors: string[] | null; watched_on: string | null; liked: boolean;
  }>(sql`
    select w.id, coalesce(t.title, w.original_title) as title, w.year, w.poster_path as poster, w.genres, w.directors,
           l.rating2, l.watched_on::text, l.liked
    from (
      select distinct on (e.work_id) e.work_id, e.rating2, e.watched_on, e.liked
      from entries e join works k on k.id = e.work_id
      where e.user_id = ${userId} and e.rating2 is not null and e.unfinished_at_min is null and k.kind in ${kinds}
      order by e.work_id, e.watched_on desc nulls last, e.created_at desc
    ) l
    join works w on w.id = l.work_id
    left join work_texts t on t.work_id = w.id and t.lang = 'ru'`);
  return r.rows.map((x) => ({
    id: x.id, title: x.title, year: x.year, poster: x.poster, rating: x.rating2 / 2,
    genres: x.genres, directors: x.directors, watchedOn: x.watched_on, liked: x.liked,
  }));
}
