// Пост → черновики сеансов: правила (domain/eventText) + Claude поверх (domain/eventLifecycle.mergeAi).
// Используют и API (форма «Вставить анонс»), и бот (пересланный пост).

import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { eventDrafts } from '../db/schema.ts';
import type { Ai } from './ai.ts';
import { dedupKey, parsePost, type ParsedPost } from '../domain/eventText.ts';
import { mergeAi, type AiPost, type DraftSession } from '../domain/eventLifecycle.ts';

export interface ImportResult {
  draftId: string;
  place: string | null;
  kind: ParsedPost['kind'];
  price: number | null;
  free: boolean;
  registration: ParsedPost['registration'];
  url: string | null;
  phone: string | null;
  langs: ParsedPost['langs'];
  sessions: (DraftSession & { duplicateOf: string | null })[];
  usedAi: boolean;
}

const TZ_OFFSET = '+05:00'; // Ташкент

export function startsAtOf(s: { date: string; time: string }): Date {
  return new Date(`${s.date}T${s.time}:00${TZ_OFFSET}`);
}

export type Parsed = Omit<ImportResult, 'draftId'>;

/** Разбор поста без сохранения: правила + ИИ + поиск повторов. place — подсказка (место канала по умолчанию). */
export async function parseAnnouncement(db: Db, ai: Ai, text: string, now = new Date(), placeHint: string | null = null): Promise<Parsed> {
  const rules = parsePost(text, now);
  let aiPost: AiPost | null = null;
  if (ai.enabled) {
    try {
      aiPost = await ai.json<AiPost>('event-parse', `Дата поста: ${now.toISOString().slice(0, 10)}\n\n${text.slice(0, 6000)}`);
    } catch {
      aiPost = null; // без ИИ работают правила
    }
  }
  const merged = mergeAi(rules, aiPost);
  const place = merged.place ?? placeHint;
  const sessions = [];
  for (const s of merged.sessions) {
    let duplicateOf: string | null = null;
    if (place) {
      const key = dedupKey(place, startsAtOf(s), s.title);
      const r = await db.execute<{ id: string }>(sql`select id from events where dedup_key = ${key} and status <> 'cancelled' limit 1`);
      duplicateOf = r.rows[0]?.id ?? null;
    }
    sessions.push({ ...s, duplicateOf });
  }
  return {
    place,
    kind: (aiPost?.kind as ParsedPost['kind'] | undefined) ?? rules.kind,
    price: rules.price ?? aiPost?.price ?? null,
    free: rules.free,
    registration: rules.registration,
    url: rules.url,
    phone: rules.phone,
    langs: rules.langs,
    sessions,
    usedAi: aiPost != null,
  };
}

export async function importPost(db: Db, ai: Ai, userId: string, text: string, now = new Date()): Promise<ImportResult> {
  const parsed = await parseAnnouncement(db, ai, text, now);
  const [d] = await db.insert(eventDrafts).values({ userId, text, parsed }).returning({ id: eventDrafts.id });
  return { draftId: d!.id, ...parsed };
}

/** Короткий ответ бота на пересланный пост. */
export function botSummary(r: ImportResult): string {
  if (!r.sessions.length) return 'Не нашёл в посте ни даты со временем, ни названия. Открой форму — заполним вручную';
  const days = [...new Set(r.sessions.map((s) => s.date))].sort();
  const span = days.length > 1 ? `${days[0]!.slice(8)}.${days[0]!.slice(5, 7)}–${days.at(-1)!.slice(8)}.${days.at(-1)!.slice(5, 7)}` : `${days[0]!.slice(8)}.${days[0]!.slice(5, 7)}`;
  const check = r.sessions.filter((s) => s.check.length).length;
  const dup = r.sessions.filter((s) => s.duplicateOf).length;
  const what = r.kind === 'book' ? 'встреч' : r.kind === 'talk' ? 'разговоров' : 'показов';
  return [
    `Нашёл ${r.sessions.length} ${what}${r.place ? ` · ${r.place}` : ''} · ${span}`,
    r.free ? 'вход свободный' : r.price ? `${r.price.toLocaleString('ru-RU')} сум` : 'цена не указана',
    check ? `проверь: ${check}` : '',
    dup ? `уже есть в афише: ${dup} — не задвоим` : '',
  ].filter(Boolean).join('\n');
}
