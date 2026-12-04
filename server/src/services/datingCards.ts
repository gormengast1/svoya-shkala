// Данные для анкеты в ленте знакомств. Только фильмы и сериалы, без скрытых записей.

import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { RARE_RATERS, type CardSource, type CardWork } from '../domain/datingCard.ts';
import type { MatchResult } from '../domain/match.ts';

const title = (lang: string) => sql`coalesce((select t.title from work_texts t where t.work_id = w.id and t.lang = ${lang}), w.original_title)`;

async function works(db: Db, q: ReturnType<typeof sql>): Promise<CardWork[]> {
  const r = await db.execute<{ work_id: string; title: string; year: number | null; poster_path: string | null }>(q);
  return r.rows.map((x) => ({ workId: x.work_id, title: x.title, year: x.year, posterPath: x.poster_path }));
}

export interface ProfileRow {
  userId: string;
  phrase: string | null;
  about: string | null;
  birthYear: number | null;
  hideAge: boolean;
  district: string | null;
  hideDistrict: boolean;
  lookingFor: string[] | null;
}

export async function loadCardSource(
  db: Db,
  p: ProfileRow,
  lang: string,
  match: Pick<MatchResult, 'score' | 'reasons'> | null,
): Promise<CardSource> {
  const uid = p.userId;
  const favorites = await works(
    db,
    sql`select w.id as work_id, ${title(lang)} as title, w.year, w.poster_path
        from lists l join list_items li on li.list_id = l.id join works w on w.id = li.work_id
        where l.owner_id = ${uid} and l.kind = 'favorites4' and not l.hidden
        order by li.position limit 4`,
  );
  const topRated = favorites.length
    ? []
    : await works(
        db,
        sql`select w.id as work_id, ${title(lang)} as title, w.year, w.poster_path
            from entries e join works w on w.id = e.work_id
            where e.user_id = ${uid} and not e.hidden and e.rating2 is not null and w.kind in ('film','series')
            group by w.id order by max(e.rating2) desc, max(e.watched_on) desc nulls last limit 4`,
      );

  const agg = await db.execute<{ films: number; entries: number; rewatches: number; reviews: number; rare: number; want: number }>(sql`
    select
      (select count(distinct e.work_id)::int from entries e join works w on w.id = e.work_id
        where e.user_id = ${uid} and not e.hidden and w.kind in ('film','series')) as films,
      (select count(*)::int from entries e where e.user_id = ${uid} and not e.hidden) as entries,
      (select count(*)::int from entries e where e.user_id = ${uid} and not e.hidden and e.rewatch) as rewatches,
      (select count(*)::int from reviews r join entries e on e.id = r.entry_id
        where e.user_id = ${uid} and not e.hidden and not r.draft) as reviews,
      (select count(*)::int from (
         select e.work_id from entries e join works w on w.id = e.work_id
         where e.user_id = ${uid} and not e.hidden and w.kind in ('film','series')
         group by e.work_id
         having (select count(distinct e2.user_id) from entries e2 where e2.work_id = e.work_id) < ${RARE_RATERS}
       ) x) as rare,
      (select count(*)::int from user_works uw where uw.user_id = ${uid} and uw.status = 'want') as want`);
  const a = agg.rows[0]!;

  // последняя оценка по каждому фильму — как в шкале
  const ratings = await db.execute<{ rating2: number }>(sql`
    select distinct on (e.work_id) e.rating2 from entries e join works w on w.id = e.work_id
    where e.user_id = ${uid} and not e.hidden and e.rating2 is not null and e.unfinished_at_min is null
      and w.kind in ('film','series')
    order by e.work_id, e.watched_on desc nulls last, e.created_at desc`);

  const recent = await db.execute<{ title: string; rating2: number | null; rewatch: boolean }>(sql`
    select ${title(lang)} as title, e.rating2, e.rewatch from entries e join works w on w.id = e.work_id
    where e.user_id = ${uid} and not e.hidden
    order by e.watched_on desc nulls last, e.created_at desc limit 1`);
  const r0 = recent.rows[0];

  return {
    userId: uid,
    phrase: p.phrase,
    about: p.about,
    birthYear: p.birthYear,
    hideAge: p.hideAge,
    district: p.district,
    hideDistrict: p.hideDistrict,
    lookingFor: p.lookingFor ?? [],
    favorites,
    topRated,
    films: a.films,
    reviews: a.reviews,
    ratings: ratings.rows.map((x) => x.rating2 / 2),
    rewatches: a.rewatches,
    entries: a.entries,
    rareWatched: a.rare,
    recent: r0 ? { title: r0.title, rating: r0.rating2 == null ? null : r0.rating2 / 2, rewatch: r0.rewatch } : null,
    match,
    wantCount: a.want,
  };
}
