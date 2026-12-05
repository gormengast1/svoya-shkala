// GET /v1/people — вся лента раздела «Люди» одним запросом (docs/people.md, раздел 2).

import type { FastifyInstance } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { requireUser } from '../app.ts';
import { datingProfiles, users } from '../db/schema.ts';
import { datingEntry, feedIsEmpty, FEED_DAYS, goTogether, similarCount, type Attendee } from '../domain/people.ts';
import { buildCard } from '../domain/datingCard.ts';
import { loadCardSource } from '../services/datingCards.ts';
import type { MatchResult } from '../domain/match.ts';

type EventRow = { id: string; title: string; place: string; starts_at: string; price: string | null; seats: number | null; kind: string; work_id: string | null; poster_path: string | null; going: number };

export async function peopleRoutes(app: FastifyInstance, { db }: Deps) {
  app.get('/people', async (req) => {
    const me = requireUser(req);
    const u = await db.query.users.findFirst({ where: eq(users.id, me) });
    const lang = u?.lang ?? 'ru';
    const until = sql`now() + make_interval(days => ${FEED_DAYS})`;
    const blockedSql = (col: ReturnType<typeof sql>) => sql`exists (select 1 from blocks b where (b.blocker_id = ${me} and b.blocked_id = ${col}) or (b.blocker_id = ${col} and b.blocked_id = ${me}))`;

    const evSelect = sql`select e.id, e.title, e.place, e.starts_at, e.price, e.seats, e.kind, e.work_id, w.poster_path,
        (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going') as going
      from events e left join works w on w.id = e.work_id`;

    // 2. «Ты идёшь»
    const going = (await db.execute<EventRow>(sql`${evSelect}
      join event_rsvps mine on mine.event_id = e.id and mine.user_id = ${me} and mine.status = 'going'
      where e.status = 'published' and e.starts_at between now() and ${until}
      order by e.starts_at limit 3`)).rows;

    // похожий вкус среди идущих — для «2 с похожим вкусом»
    const similarFor = async (eventId: string) => {
      const r = await db.execute<{ score: number | null }>(sql`
        select m.score from event_rsvps r
        left join match_scores m on (m.a = ${me} and m.b = r.user_id) or (m.b = ${me} and m.a = r.user_id)
        where r.event_id = ${eventId} and r.status = 'going' and r.user_id <> ${me}`);
      return similarCount(r.rows.map((x) => x.score));
    };

    // 3. «Идёте вместе?» — для ближайшего показа, на который я иду
    const myProfile = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, me) });
    const meReady = Boolean(myProfile?.enabled && myProfile.approved && !myProfile.paused);
    let together: { eventId: string; cards: ReturnType<typeof buildCard>[] } | null = null;
    const first = going[0];
    if (first) {
      const rows = await db.execute<{ user_id: string; score: number | null; only_same_event: boolean; ready: boolean; blocked: boolean; swiped: boolean; phrase: string | null; about: string | null; birth_year: number | null; hide_age: boolean; district: string | null; hide_district: boolean; looking_for: string[] | null }>(sql`
        select p.user_id, m.score, p.only_same_event, (p.enabled and p.approved and not p.paused) as ready,
          ${blockedSql(sql`p.user_id`)} as blocked,
          exists (select 1 from swipes s where s.from_id = ${me} and s.to_id = p.user_id) as swiped,
          p.phrase, p.about, p.birth_year, p.hide_age, p.district, p.hide_district, p.looking_for
        from event_rsvps r join dating_profiles p on p.user_id = r.user_id
        left join match_scores m on (m.a = ${me} and m.b = p.user_id) or (m.b = ${me} and m.a = p.user_id)
        where r.event_id = ${first.id} and r.status = 'going' and r.user_id <> ${me}`);
      const att: Attendee[] = rows.rows.map((r) => ({ userId: r.user_id, score: r.score, onlySameEvent: r.only_same_event, blocked: r.blocked, swiped: r.swiped, datingReady: r.ready }));
      const pick = goTogether(true, meReady, att);
      const cards = [];
      for (const a of pick) {
        const r = rows.rows.find((x) => x.user_id === a.userId)!;
        const reasons: MatchResult['reasons'] = [{ kind: 'same-event', count: 1 }];
        const src = await loadCardSource(db, { userId: r.user_id, phrase: r.phrase, about: r.about, birthYear: r.birth_year, hideAge: r.hide_age, district: r.district, hideDistrict: r.hide_district, lookingFor: r.looking_for }, lang, { score: r.score ?? 0, reasons });
        cards.push(buildCard(src, new Date()));
      }
      together = { eventId: first.id, cards };
    }

    // 4–5. Ближайшие показы и книжные встречи, кроме тех, куда уже иду
    const upcoming = (kind: string) => db.execute<EventRow>(sql`${evSelect}
      where e.status = 'published' and e.visibility = 'public' and e.kind = ${kind} and e.starts_at between now() and ${until}
        and not exists (select 1 from event_rsvps mine where mine.event_id = e.id and mine.user_id = ${me} and mine.status = 'going')
      order by e.starts_at limit 3`);
    const screenings = (await upcoming('screening')).rows;
    const books = (await upcoming('book')).rows;
    const bookProgress = await db.execute<{ work_id: string; progress: number | null; progress_unit: string | null; pages: number | null }>(sql`
      select uw.work_id, uw.progress, uw.progress_unit, w.pages from user_works uw join works w on w.id = uw.work_id
      where uw.user_id = ${me} and uw.status = 'in_progress' and uw.work_id in (select work_id from events where kind = 'book' and starts_at > now())`);
    const pct = (wid: string | null) => {
      const b = bookProgress.rows.find((x) => x.work_id === wid);
      if (!b || b.progress == null) return null;
      if (b.progress_unit === 'percent') return b.progress;
      return b.pages ? Math.min(100, Math.round((b.progress / b.pages) * 100)) : null;
    };

    // 6. Друзья за неделю
    const friends = (await db.execute<{ user_id: string; name: string; work_id: string; title: string; poster_path: string | null; rating2: number | null; watched_on: string | null }>(sql`
      select e.user_id, fu.name, e.work_id,
        coalesce((select t.title from work_texts t where t.work_id = w.id and t.lang = ${lang}), w.original_title) as title,
        w.poster_path, e.rating2, e.watched_on
      from follows f join entries e on e.user_id = f.followee_id join users fu on fu.id = e.user_id join works w on w.id = e.work_id
      where f.follower_id = ${me} and not e.hidden and e.created_at > now() - interval '7 days' and not ${blockedSql(sql`e.user_id`)}
      order by e.created_at desc limit 5`)).rows;

    // 7. Знакомства
    const sw = (await db.execute<{ n: number; oldest: string | null }>(sql`
      select count(*)::int as n, min(at) as oldest from swipes where from_id = ${me} and at > now() - interval '24 hours'`)).rows[0]!;
    const cand = (await db.execute<{ n: number }>(sql`
      select count(*)::int as n from dating_profiles p
      where p.enabled and p.approved and not p.paused and p.user_id <> ${me}
        and not exists (select 1 from swipes s where s.from_id = ${me} and s.to_id = p.user_id)
        and not ${blockedSql(sql`p.user_id`)}
        and (not p.only_same_event or exists (
          select 1 from event_rsvps a join event_rsvps b on a.event_id = b.event_id
          where a.user_id = ${me} and b.user_id = p.user_id and a.status = 'going' and b.status = 'going'))`)).rows[0]!;
    const mutualNew = (await db.execute<{ n: number }>(sql`
      select count(*)::int as n from swipes a join swipes b on a.from_id = b.to_id and a.to_id = b.from_id
      where a.from_id = ${me} and a.interested and b.interested and greatest(a.at, b.at) > now() - interval '3 days'
        and not ${blockedSql(sql`a.to_id`)}`)).rows[0]!;
    const dating = datingEntry(myProfile ?? null, { count: sw.n, oldestAt: sw.oldest ? new Date(sw.oldest) : null }, cand.n, mutualNew.n);

    const goingOut = [];
    for (const e of going) goingOut.push({ ...e, similar: await similarFor(e.id) });
    const shotsOut = [];
    for (const e of screenings) shotsOut.push({ ...e, similar: await similarFor(e.id) });

    const counts = { going: going.length, goTogether: together?.cards.length ?? 0, screenings: screenings.length, books: books.length, friends: friends.length, dating };
    return {
      empty: feedIsEmpty(counts),
      going: goingOut,
      goTogether: together,
      screenings: shotsOut,
      books: books.map((b) => ({ ...b, myProgress: pct(b.work_id) })),
      friends: friends.map((f) => ({ ...f, rating: f.rating2 == null ? null : f.rating2 / 2 })),
      dating,
    };
  });
}
