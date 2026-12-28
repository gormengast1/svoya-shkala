import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { users } from '../db/schema.ts';
import { handleFrom } from '../domain/people.ts';

// Открывает профиль тому, у кого ещё нет имени профиля. Кто закрыл сам, имя уже имеет, и его это не касается.
export async function openProfile(db: Db, u: { id: string; name: string }, showPhoto: boolean): Promise<boolean> {
  const first = u.name.split(' ')[0]!; // фамилию в ссылку не берём
  for (let i = 0; i < 8; i++) {
    const handle = handleFrom(first, i ? String(Math.floor(Math.random() * 10 ** Math.min(i + 1, 6))) : '');
    if (await db.$count(users, eq(users.handle, handle))) continue;
    try {
      await db.update(users).set({ handle, showPhoto, openedAt: new Date() }).where(and(eq(users.id, u.id), isNull(users.handle)));
      return true;
    } catch (e) {
      if (((e as Error).cause as { code?: unknown } | undefined)?.code !== '23505') throw e; // имя заняли в тот же миг
    }
  }
  return false;
}

// Кто пришёл, когда профили были закрыты: автор решил открыть всем сразу (28 дек.). Фото им не включаем, про него не спрашивали.
// Повтор безопасен: открытых и закрывшихся сам отбор не берёт
export async function openEveryone(db: Db): Promise<number> {
  const all = await db.select({ id: users.id, name: users.name }).from(users).where(and(isNull(users.handle), isNull(users.openedAt), isNull(users.deletedAt), isNull(users.mutedAt)));
  let n = 0;
  for (const u of all) if (await openProfile(db, u, false)) n++;
  return n;
}
