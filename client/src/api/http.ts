import { ApiError, type Api, type EntryResult, type NewEntry } from './types.ts';
import { tg } from '../tg.ts';

// Настоящий сервер. Вход — по initData Telegram, дальше токен сессии в заголовке.
// Записи без сети ложатся в очередь (localStorage) и уходят, когда сеть вернётся;
// clientId не даёт серверу создать дубль при повторной отправке.

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const OUTBOX = 'kk.outbox';

interface Queued {
  entry: NewEntry;
  title: string;
  poster: string | null;
}

export function readOutbox(): Queued[] {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX) ?? '[]') as Queued[];
  } catch {
    return [];
  }
}
function writeOutbox(q: Queued[]) {
  localStorage.setItem(OUTBOX, JSON.stringify(q));
}

export function createHttpApi(): Api {
  let token: string | null = null;
  let flushing = false;

  async function call<T>(method: string, path: string, body?: unknown | FormData): Promise<T> {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${BASE}/v1${path}`, { method, headers, body: payload });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      throw new ApiError(res.status, j.error ?? 'http', j.message ?? 'Сервер не ответил, попробуйте ещё раз');
    }
    return (await res.json()) as T;
  }

  async function flush() {
    if (flushing || !token) return;
    flushing = true;
    try {
      let q = readOutbox();
      while (q.length) {
        const [first] = q;
        try {
          await call('POST', '/entries', first!.entry);
        } catch (e) {
          if (e instanceof TypeError) break; // сети всё ещё нет
          // сервер отказал (например, фильм удалён): не держим запись вечно
        }
        q = readOutbox().filter((x) => x.entry.clientId !== first!.entry.clientId);
        writeOutbox(q);
      }
    } finally {
      flushing = false;
    }
  }
  window.addEventListener('online', () => void flush());

  return {
    demo: false,

    async login() {
      const r = await call<{ token: string; user: { id: string; name: string; lang: string }; startParam: string | null }>(
        'POST',
        '/auth/telegram',
        { initData: tg?.initData ?? '' },
      );
      token = r.token;
      void flush();
      return { me: r.user, startParam: r.startParam };
    },

    diary: (offset = 0) => call('GET', `/me/diary?offset=${offset}&limit=40`),
    search: (q) => call('GET', `/search?kind=film&q=${encodeURIComponent(q)}`),
    addTmdb: (id) => call('POST', `/works/tmdb/${id}`),
    work: (id) => call('GET', `/works/${id}`),

    async createEntry(entry, show) {
      try {
        return await call<EntryResult>('POST', '/entries', entry);
      } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        writeOutbox([...readOutbox(), { entry, ...show }]);
        return { id: null, queued: true, percentile: null, label: null, scale: null };
      }
    },

    pendingDiary() {
      return readOutbox().map(({ entry, title, poster }) => ({
        id: entry.clientId,
        workId: entry.workId,
        title,
        year: null,
        poster,
        watchedOn: entry.watchedOn,
        rating: entry.rating,
        rewatch: entry.rewatch,
        liked: entry.liked,
        inCinema: entry.inCinema,
        hasReview: !!entry.review,
        createdAt: new Date().toISOString(),
        pending: true,
      }));
    },

    async deleteEntry(id) {
      // запись ещё в очереди — просто убираем из очереди
      const q = readOutbox();
      if (q.some((x) => x.entry.clientId === id)) {
        writeOutbox(q.filter((x) => x.entry.clientId !== id));
        return;
      }
      await call('DELETE', `/entries/${id}`);
    },

    want: () => call('GET', '/me/want'),
    setWant: async (workId, on) => {
      await call(on ? 'PUT' : 'DELETE', `/me/want/${workId}`);
    },
    scale: () => call('GET', '/me/scale?kind=film'),
    recap: (year) => call('GET', `/me/recap?year=${year}`),
    importFile(file) {
      const fd = new FormData();
      fd.append('file', file, file.name);
      return call('POST', '/imports', fd);
    },
    importStatus: (id) => call('GET', `/imports/${id}`),
  };
}
