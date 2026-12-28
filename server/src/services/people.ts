import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { fromRating2 } from './scaleStore.ts';
import { shownTitle, type Lang } from './titles.ts';

// Кого и что видно другим. Все запросы про чужое идут через эти два условия.

// u — строка users. Себя видно всегда; остальных, только если профиль открыт и никто никого не заблокировал
export const seenBy = (viewer: string): SQL => sql`(u.id = ${viewer} or (
  u.opened_at is not null and u.deleted_at is null and u.muted_at is null
  and not exists (select 1 from blocks b where (b.blocker_id = ${viewer} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${viewer}))))`;

// e — запись, w — работа. «Только я», недосмотренное и книги, которые человек добавил сам, другим не видны
export const shared = sql`(not e.hidden and e.unfinished_at_min is null and w.added_by is null)`;
const reviewShared = (viewer: string) => sql`(not r.draft and (r.removed_at is null or e.user_id = ${viewer}))`;

export const photo = sql`case when u.show_photo then u.photo_url end`;

export type Person = { handle: string; name: string; photo: string | null };
export interface Card {
  id: string; // запись
  workId: string; kind: string; title: string; year: number | null; poster: string | null; directors: string[] | null;
  who: Person;
  mine: boolean;
  watchedOn: string | null; at: string;
  rating: number | null; liked: boolean; rewatch: boolean;
  review: { id: string; body: string; spoiler: boolean; likes: number; comments: number; liked: boolean; removed: boolean } | null;
}

type Row = Omit<Card, 'who' | 'rating' | 'review'> & {
  handle: string | null; name: string; photo: string | null; rating2: number | null;
  rid: string | null; body: string; spoiler: boolean; likes: number; comments: number; rliked: boolean; removed: boolean;
};

// Записи людей вместе с рецензией: лента, чужой дневник, рецензии на карточке
export async function cards(db: Db, viewer: string, lang: Lang, q: { where: SQL; order: SQL; limit: number; offset?: number }): Promise<Card[]> {
  const { rows } = await db.execute<Row & Record<string, unknown>>(sql`
    select e.id, w.id as "workId", w.kind, ${shownTitle(lang, 'w')} as title, w.year, w.poster_path as poster, w.directors,
      u.handle, u.name, ${photo} as photo, u.id = ${viewer} as mine, e.watched_on as "watchedOn", e.created_at as at,
      e.rating2, e.liked, e.rewatch, r.id as rid, r.body, r.spoiler, r.removed_at is not null as removed,
      (select count(*)::int from review_likes l where l.review_id = r.id) as likes,
      (select count(*)::int from comments c join users u on u.id = c.user_id where c.review_id = r.id and c.removed_at is null and ${seenBy(viewer)}) as comments,
      exists (select 1 from review_likes l where l.review_id = r.id and l.user_id = ${viewer}) as rliked
    from entries e join works w on w.id = e.work_id join users u on u.id = e.user_id
    left join reviews r on r.entry_id = e.id and ${reviewShared(viewer)}
    where ${seenBy(viewer)} and (${shared} or e.user_id = ${viewer}) and ${q.where}
    order by ${q.order}, e.id limit ${q.limit} offset ${q.offset ?? 0}`);
  return rows.map(({ handle, name, photo, rating2, rid, body, spoiler, likes, comments, rliked, removed, ...x }) => ({
    ...x,
    who: { handle: handle ?? '', name, photo },
    rating: fromRating2(rating2),
    review: rid ? { id: rid, body, spoiler, likes, comments, liked: rliked, removed } : null,
  }));
}
