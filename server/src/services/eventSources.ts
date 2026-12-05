// Автосбор афиши: раз в час читаем публичные ленты каналов организаторов (t.me/s/<канал>),
// новые посты-анонсы разбираем (правила + ИИ) и кладём сеансы в афишу.
// Доверенный канал — сразу «опубликовано», остальные — «на проверке» в админ-боте.
// Берём только каналы самих организаторов; у каждого события — ссылка на оригинальный пост.

import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { events, eventSources, users } from '../db/schema.ts';
import type { Ai } from './ai.ts';
import { dedupKey } from '../domain/eventText.ts';
import { looksLikeAnnounce, newPosts, parseChannelPage, type ChannelPost } from '../domain/telegramPreview.ts';
import { parseAnnouncement, startsAtOf } from './eventImport.ts';

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface PollResult {
  channel: string;
  posts: number; // новых постов
  announces: number; // из них похожих на анонс
  created: string[];
  merged: string[]; // повторы — добавили источник
  error: string | null;
}

const UA = 'KinokubrikBot/1.0 (+https://t.me/kinokubrik_bot; афиша показов)';
export const MAX_FAILURES = 5; // после пяти ошибок подряд канал выключаем и пишем админу

export async function fetchChannel(channel: string, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<string> {
  const res = await fetcher(`https://t.me/s/${channel}`);
  if (!res.ok) throw new Error(`t.me ответил ${res.status}`);
  return res.text();
}

async function adminId(db: Db): Promise<string | null> {
  const r = await db.query.users.findFirst({ where: eq(users.role, 'admin') });
  return r?.id ?? null;
}

export async function pollSource(
  db: Db,
  ai: Ai,
  source: typeof eventSources.$inferSelect,
  fetcher?: Fetcher,
  now = new Date(),
): Promise<PollResult & { reviewIds: string[]; publishedIds: string[] }> {
  const res = { channel: source.channel, posts: 0, announces: 0, created: [] as string[], merged: [] as string[], error: null as string | null, reviewIds: [] as string[], publishedIds: [] as string[] };
  let posts: ChannelPost[];
  try {
    posts = newPosts(parseChannelPage(await fetchChannel(source.channel, fetcher), source.channel), source.lastPostId, now);
  } catch (e) {
    res.error = (e as Error).message;
    const failures = source.failures + 1;
    await db.update(eventSources).set({ lastCheckedAt: now, lastError: res.error, failures, enabled: failures < MAX_FAILURES }).where(eq(eventSources.id, source.id));
    return res;
  }
  res.posts = posts.length;
  const organizerId = source.organizerId ?? (await adminId(db));
  if (!organizerId) throw new Error('Нет админа: назначьте роль admin, от его имени создаются события из каналов');
  const status = source.trusted ? 'published' : 'review';

  for (const post of posts) {
    if (!looksLikeAnnounce(post.text)) continue;
    res.announces++;
    const parsed = await parseAnnouncement(db, ai, post.text, post.at, source.defaultPlace);
    const place = parsed.place ?? source.defaultPlace ?? source.title ?? source.channel;
    for (const s of parsed.sessions) {
      const startsAt = startsAtOf(s);
      if (startsAt.getTime() < now.getTime()) continue; // прошедшие сеансы не нужны
      const key = dedupKey(place, startsAt, s.title);
      const dup = await db.execute<{ id: string }>(sql`select id from events where dedup_key = ${key} and status <> 'cancelled' limit 1`);
      const src = { channel: source.channel, url: post.url, at: now.toISOString() };
      if (dup.rows[0]) {
        await db.execute(sql`update events set sources = sources || ${JSON.stringify([src])}::jsonb where id = ${dup.rows[0].id} and not sources @> ${JSON.stringify([{ url: post.url }])}::jsonb`);
        res.merged.push(dup.rows[0].id);
        continue;
      }
      const work = await db.execute<{ id: string }>(sql`
        select w.id from works w left join work_texts t on t.work_id = w.id
        where lower(coalesce(t.title, w.original_title)) = lower(${s.title}) or lower(w.original_title) = lower(${s.title})
        order by (w.year = ${s.year ?? -1}) desc, w.year desc nulls last limit 1`);
      const [ev] = await db
        .insert(events)
        .values({
          organizerId, workId: work.rows[0]?.id ?? null, kind: parsed.kind ?? source.kind, title: s.title, place, startsAt,
          price: parsed.free ? 'бесплатно' : parsed.price ? `${parsed.price.toLocaleString('ru-RU')} сум` : null,
          ticketUrl: parsed.url ?? post.url, status, hall: s.hall ?? null, langs: parsed.langs,
          registration: parsed.registration, dedupKey: key, sources: [src],
        })
        .returning({ id: events.id });
      res.created.push(ev!.id);
      (status === 'published' ? res.publishedIds : res.reviewIds).push(ev!.id);
    }
  }
  const lastId = posts.length ? Math.max(...posts.map((p) => p.id)) : source.lastPostId;
  await db.update(eventSources).set({ lastPostId: lastId, lastCheckedAt: now, lastError: null, failures: 0 }).where(eq(eventSources.id, source.id));
  return res;
}
