import jpeg from 'jpeg-js';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { covers, coverSpines } from '../db/schema.ts';
import { spineOf, type Spine } from '../domain/spine.ts';

// Цвета корешков считает сервер: телефону чужую картинку показать можно, а прочитать её точки нельзя.
// Ключ — адрес обложки, поэтому одна книга считается один раз на всех.

const HOSTS = /^(books\.google\.com|books\.googleusercontent\.com|covers\.openlibrary\.org|([\w-]+\.)?fantlab\.ru)$/;
const BYTES = 1_500_000;
const OWN = /^\/v1\/covers\/([\da-f-]{36})$/;

// Обложки с полки человека, у которых цветов ещё нет
export async function unpainted(db: Db, userId: string): Promise<string[]> {
  const r = await db.execute<{ poster: string }>(sql`
    select distinct coalesce(u.custom_poster, w.poster_path) as poster
    from user_works u join works w on w.id = u.work_id and w.kind = 'book'
    where u.user_id = ${userId} and coalesce(u.custom_poster, w.poster_path) is not null
      and not exists (select 1 from cover_spines s where s.poster = coalesce(u.custom_poster, w.poster_path))
    limit 500`);
  return r.rows.map((x) => x.poster);
}

export function decode(bytes: Uint8Array): Spine | null {
  try {
    return spineOf(jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 6, maxMemoryUsageInMB: 64 }));
  } catch {
    return null; // не JPEG или битый файл: корешок останется серым
  }
}

async function load(db: Db, poster: string, get: typeof fetch): Promise<Uint8Array | null> {
  const own = OWN.exec(poster);
  if (own) return (await db.query.covers.findFirst({ where: eq(covers.id, own[1]!) }))?.data ?? null;
  const url = URL.canParse(poster) ? new URL(poster) : null;
  if (url?.protocol !== 'https:' || !HOSTS.test(url.host)) return null;
  if (url.host === 'covers.openlibrary.org') url.pathname = url.pathname.replace('-L.jpg', '-M.jpg');
  const r = await get(url, { signal: AbortSignal.timeout(8000) });
  if (r.status === 429 || r.status >= 500) throw new Error(`Обложка не ответила: ${r.status}`); // повторим позже
  if (!r.ok || Number(r.headers.get('content-length')) > BYTES) return null;
  const data = new Uint8Array(await r.arrayBuffer());
  return data.length > BYTES ? null : data;
}

export async function paintOne(db: Db, poster: string, get: typeof fetch = fetch): Promise<void> {
  const bytes = await load(db, poster, get);
  const colours = bytes && decode(bytes);
  await db.insert(coverSpines).values({ poster, colours }).onConflictDoNothing();
}
