import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { importRows, imports, listItems, lists, type MovedList } from '../db/schema.ts';
import { LIST_FILMS, LISTS } from '../domain/lists.ts';
import type { ImportedFilm } from '../import/letterboxd.ts';

// Списки из файла Letterboxd. Фильмы к этому времени уже найдены, осталось расставить их по местам.
// Список, который переносили раньше, узнаём по его адресу: дописываем в конец недостающее, а название,
// порядок и «Только я» не трогаем, человек мог их поменять. Возвращает, сколько списков стало новыми.
export async function moveLists(db: Db, imp: { id: string; userId: string; lists: MovedList[] }): Promise<number> {
  if (!imp.lists.length) return 0;
  const rows = await db.query.importRows.findMany({ where: and(eq(importRows.importId, imp.id), inArray(importRows.status, ['matched', 'fixed'])), columns: { workId: true, payload: true } });
  const films = new Map<string, { workId: string; at: number; note: string | null }[]>();
  for (const r of rows) {
    for (const l of (r.payload as ImportedFilm).lists ?? []) {
      const f = { workId: r.workId!, at: l.at, note: l.note };
      const same = films.get(l.key);
      if (same) same.push(f);
      else films.set(l.key, [f]);
    }
  }
  let made = 0;
  const done: MovedList[] = [];
  let room = LISTS - (await db.$count(lists, and(eq(lists.ownerId, imp.userId), eq(lists.kind, 'own'), sql`${lists.deletedAt} is null`)));
  for (const l of imp.lists) {
    const items = (films.get(l.key) ?? []).sort((a, b) => a.at - b.at);
    const id = await db.transaction(async (tx) => {
      const [old] = await tx.select({ id: lists.id }).from(lists).where(and(eq(lists.ownerId, imp.userId), eq(lists.sourceKey, l.key), sql`${lists.deletedAt} is null`)).limit(1);
      if (!old && (room <= 0 || !items.length)) return null;
      const listId = old?.id ?? (await tx.insert(lists).values({ ownerId: imp.userId, title: l.title, note: l.note, hidden: true, sourceKey: l.key }).returning({ id: lists.id }))[0]!.id;
      const [last] = (await tx.select({ at: sql<number>`coalesce(max(${listItems.position}) + 1, 0)::int`, n: sql<number>`count(*)::int` }).from(listItems).where(eq(listItems.listId, listId))) as [{ at: number; n: number }];
      const have = new Set(old ? (await tx.select({ id: listItems.workId }).from(listItems).where(eq(listItems.listId, listId))).map((x) => x.id) : []);
      // разные строки файла могли найтись одним фильмом: ставим его один раз
      const fresh = items.filter((x) => !have.has(x.workId) && have.add(x.workId)).slice(0, LIST_FILMS - last.n);
      if (fresh.length) await tx.insert(listItems).values(fresh.map((x, i) => ({ listId, workId: x.workId, position: last.at + i, note: x.note })));
      if (!old) {
        room--;
        made++;
      }
      return { id: listId, made: !old };
    });
    done.push(id ? { ...l, ...id } : l);
  }
  // задачу могли повторить: новое в прошлый раз остаётся новым
  const before = new Set(imp.lists.filter((l) => l.made).map((l) => l.id));
  await db.update(imports).set({ lists: done.map((l) => (before.has(l.id) ? { ...l, made: true } : l)) }).where(eq(imports.id, imp.id));
  return made;
}
