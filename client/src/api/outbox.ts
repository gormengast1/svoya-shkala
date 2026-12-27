import { ApiError, type NewEntry } from './types.ts';

// Очередь записей, которые не дошли до сервера. Правило одно: запись человека не пропадает молча.
// Временный сбой (нет сети, сервер упал, сессия кончилась) — ждём и пробуем снова.
// Отказ по существу (фильм ещё не вышел) — запись остаётся в дневнике с причиной, решает человек.

export interface Queued {
  entry: NewEntry;
  title: string;
  poster: string | null;
  kind?: string;
  at: string;
  refused?: string; // почему сервер отказал
}

export const isPassing = (e: unknown) =>
  !(e instanceof ApiError) || e.status >= 500 || e.status === 401 || e.status === 408 || e.status === 429;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createOutbox(o: { store: Store; key: string; send: (e: NewEntry) => Promise<unknown>; onChange?: () => void }) {
  let running: Promise<void> | null = null;

  function list(): Queued[] {
    try {
      const q: unknown = JSON.parse(o.store.getItem(o.key) ?? '[]');
      return Array.isArray(q) ? (q as Queued[]) : [];
    } catch {
      return [];
    }
  }
  function write(q: Queued[]) {
    if (q.length) o.store.setItem(o.key, JSON.stringify(q));
    else o.store.removeItem(o.key);
  }
  const has = (clientId: string) => list().some((x) => x.entry.clientId === clientId);
  const change = (clientId: string, f: (x: Queued) => Queued | null) =>
    write(list().flatMap((x) => (x.entry.clientId === clientId ? (f(x) ?? []) : x)));

  async function pass() {
    let changed = false;
    for (const { entry } of list().filter((x) => !x.refused)) {
      if (!has(entry.clientId)) continue; // успели отменить, пока шла предыдущая
      try {
        await o.send(entry);
        change(entry.clientId, () => null);
      } catch (e) {
        if (isPassing(e)) break;
        change(entry.clientId, (x) => ({ ...x, refused: (e as ApiError).message }));
      }
      changed = true;
    }
    if (changed) o.onChange?.();
  }

  return {
    list,
    has,
    add(entry: NewEntry, show: { title: string; poster: string | null; kind?: string }) {
      if (!has(entry.clientId)) write([...list(), { entry, ...show, at: new Date().toISOString() }]);
    },
    remove: (clientId: string) => change(clientId, () => null),
    retry: (clientId: string) => change(clientId, ({ refused: _, ...x }) => x),
    // две отправки сразу не запускаем: ждём ту, что уже идёт
    flush: () => (running ??= pass().finally(() => (running = null))),
    waiting: () => list().some((x) => !x.refused),
  };
}
