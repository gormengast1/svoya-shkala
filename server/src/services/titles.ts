import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { works, workTexts } from '../db/schema.ts';
import type { TmdbClient } from './tmdb.ts';

// Названия и описания на трёх языках. Русское есть почти всегда, узбекское редко:
// тогда показываем русское, под ним фильмы и идут в прокате. Для английского запас — оригинал.
export type Lang = 'ru' | 'uz' | 'en';
export const LANGS = ['ru', 'uz', 'en'] as const;
export const langOf = (s: unknown): Lang => LANGS.find((l) => l === String(s ?? '').slice(0, 2)) ?? 'ru';

const ORDER: Record<Lang, Lang[]> = { ru: ['ru'], uz: ['uz', 'ru'], en: ['en'] };

// Название для списков. Подзапросом, а не join: у работы бывает несколько языков, строки
// не должны множиться. Имена колонок словами: в запросе без join drizzle подставляет их без таблицы.
export function shownTitle(lang: Lang, table: 'works' | 'w' = 'works') {
  const w = sql.raw(table);
  const tries = ORDER[lang].map((l) => sql`(select t.title from work_texts t where t.work_id = ${w}.id and t.lang = ${l} limit 1)`);
  return sql<string>`coalesce(${sql.join(tries, sql`, `)}, ${w}.original_title)`;
}

type Text = { lang: string; title: string; overview: string | null; source?: string };

// Что написать на карточке. Описание берём и на другом языке, но говорим на каком.
export function shownText(texts: Text[], lang: Lang, original: string) {
  const find = (l: Lang) => texts.find((t) => t.lang === l);
  const by = [...ORDER[lang], ...(lang === 'ru' ? [] : (['ru', 'en'] as const))].map(find).find((t) => t?.overview);
  return { title: ORDER[lang].map(find).find((t) => t)?.title ?? original, overview: by?.overview ?? null, overviewLang: by?.lang ?? null, byAi: by?.source === 'ai' };
}

interface Movie {
  title?: string; original_title?: string; overview?: string;
  name?: string; original_name?: string; // у сериалов
  translations?: { translations?: { iso_639_1?: string; data?: { title?: string; name?: string; overview?: string } }[] };
}

// Ответ TMDB (запрошен по-русски) → строки work_texts. Английская есть всегда: по ней видно,
// что переводы уже спрашивали.
export function textsOf(m: Movie): Text[] {
  const found = (l: Lang) => {
    const all = (m.translations?.translations ?? []).filter((t) => t.iso_639_1 === l).map((t) => t.data ?? {});
    return { title: all.map((d) => d.title || d.name).find(Boolean), overview: all.find((d) => d.overview)?.overview || null };
  };
  const original = m.original_title ?? m.original_name ?? m.title ?? m.name ?? '';
  const ru = m.title || m.name || original;
  const en = found('en');
  const uz = found('uz');
  return [
    { lang: 'ru', title: ru, overview: m.overview || null },
    { lang: 'en', title: en.title || original, overview: en.overview },
    ...(uz.title || uz.overview ? [{ lang: 'uz', title: uz.title || ru, overview: uz.overview }] : []),
  ];
}

export async function saveTexts(db: Db, workId: string, m: Movie) {
  await db
    .insert(workTexts)
    .values(textsOf(m).map((t) => ({ workId, ...t, source: 'tmdb' as const })))
    .onConflictDoUpdate({ target: [workTexts.workId, workTexts.lang], set: { title: sql`excluded.title`, overview: sql`excluded.overview` } });
}

const untranslated = sql`not exists (select 1 from work_texts t where t.work_id = works.id and t.lang = 'en')`;

// Фильмы, добавленные до появления языков: переводы спрашиваем, когда карточку открыли
export async function translateOne(db: Db, tmdb: TmdbClient, workId: string) {
  const w = await db.query.works.findFirst({ where: eq(works.id, workId) });
  if (!w?.tmdbId) return;
  try {
    await saveTexts(db, w.id, await tmdb.movie(w.tmdbId));
  } catch (e) {
    // фильм из TMDB убрали: английская строка с оригиналом, чтобы больше не спрашивать
    if (!(e instanceof Error && e.message.startsWith('TMDB 404'))) throw e;
    await db.insert(workTexts).values({ workId: w.id, lang: 'en', title: w.originalTitle, source: 'tmdb' }).onConflictDoNothing();
  }
}

// …и заранее для всей полки человека, который читает не по-русски
export const untranslatedOf = async (db: Db, userId: string) =>
  (
    await db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.kind, 'film'), sql`works.tmdb_id is not null`, untranslated, inArray(works.id, sql`(select work_id from entries where user_id = ${userId} union select work_id from user_works where user_id = ${userId})`)))
  ).map((w) => w.id);
