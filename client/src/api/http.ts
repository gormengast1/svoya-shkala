import { ApiError, type Api, type EntryResult, type Me, type WorkLite } from './types.ts';
import { createOutbox, isPassing } from './outbox.ts';
import { today } from '../format.ts';
import { forgetKept } from '../kept.ts';
import { setLinked } from '../store.ts';
import { report } from '../report.ts';
import { tg } from '../tg.ts';
import { lang, tr, trReady } from '../i18n.ts';

// Настоящий сервер. Вход — по initData Telegram, дальше токен сессии в заголовке.
// Записи, которые не дошли, ложатся в очередь (outbox.ts); clientId не даёт серверу
// создать дубль при повторной отправке.

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const TIMEOUT = 15_000; // связь «есть, но не идёт»: дольше человек ждать не станет
const UPLOAD_TIMEOUT = 120_000;

// Сколько раз приложение сворачивали
let left = 0;
document.addEventListener('visibilitychange', () => document.hidden && left++);
const onScreen = () =>
  new Promise<void>((done) => {
    const look = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', look);
      setTimeout(done, 300); // сети нужен миг, чтобы проснуться
    };
    document.addEventListener('visibilitychange', look);
    look();
  });

function jpegForm(jpeg: Blob) {
  const fd = new FormData();
  fd.append('file', jpeg, 'picture.jpg');
  return fd;
}

export function createHttpApi(onSynced: () => void = () => {}): Api {
  let token: string | null = null;
  let entering: ReturnType<typeof enter> | null = null;

  async function request<T>(method: string, path: string, body?: unknown | FormData, again = true): Promise<T> {
    const was = left;
    const headers: Record<string, string> = { 'x-lang': lang }; // на каком языке названия и описания
    if (token) headers.authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res: Response;
    try {
      const signal = AbortSignal.timeout(body instanceof FormData ? UPLOAD_TIMEOUT : TIMEOUT);
      res = await fetch(`${BASE}/v1${path}`, { method, headers, body: payload, signal });
    } catch {
      // свёрнутому приложению система рвёт запросы: это не обрыв связи, спрашиваем ещё раз, когда вернулись.
      // Только то, что ничего не меняет: запись могла и дойти
      if (again && was !== left && (method === 'GET' || path === '/auth/telegram')) {
        await onScreen();
        return request<T>(method, path, body, false);
      }
      setLinked(false);
      throw new Error(tr('Нет связи. Проверь интернет и попробуй ещё раз'));
    }
    if (res.ok) setLinked(true);
    else {
      const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      // ответил не наш сервер, а площадка (срок вышел, функция упала): сам сервер об этом не узнает
      if (!j.error) report(`Ответ ${res.status} без объяснения: ${method} ${path.split('?')[0]!.replace(/[\da-f-]{36}|\d+/g, ':id')}`);
      setLinked(res.status < 500 || !!j.error); // отказ нашего сервера, даже из-за TMDB, — это не обрыв связи
      throw new ApiError(res.status, j.error ?? 'http', j.message ? trReady(j.message) : tr('Сервер не ответил, попробуй ещё раз'));
    }
    return (await res.json()) as T;
  }

  async function enter() {
    const r = await request<{ token: string; user: Me; startParam: string | null }>(
      'POST',
      '/auth/telegram',
      { initData: tg?.initData ?? '' },
    );
    token = r.token;
    return r;
  }
  const login = () => (entering ??= enter().finally(() => (entering = null)));

  // Сессия живёт неделю, а приложение могут не закрывать дольше: входим заново и повторяем один раз.
  // Экраны открываются из памяти телефона раньше, чем закончился вход: запрос его подождёт.
  async function call<T>(method: string, path: string, body?: unknown | FormData): Promise<T> {
    if (!token) await login();
    try {
      return await request<T>(method, path, body);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      token = null;
      await login();
      return request<T>(method, path, body);
    }
  }

  // Очередь своя у каждого аккаунта: в одном Telegram их бывает несколько, а хранилище общее.
  const outbox = createOutbox({
    store: localStorage,
    key: `kk.outbox.${tg?.initDataUnsafe.user?.id ?? 0}`,
    send: (e) => call('POST', '/entries', e),
    onChange: onSynced,
  });

  // Сервер мог упасть при живой сети: события online тогда не будет, поэтому ещё и таймер.
  let delay = 5_000;
  let timer: number | undefined;
  async function flush() {
    window.clearTimeout(timer);
    if (!token) {
      if (!outbox.waiting()) return;
      // открылись без связи: входим, как только она появится
      if (!(await login().then(() => true, () => false))) return again();
    }
    await outbox.flush();
    if (!outbox.waiting()) {
      delay = 5_000;
      return;
    }
    again();
  }
  function again() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), delay);
    delay = Math.min(delay * 2, 300_000);
  }
  window.addEventListener('online', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void flush();
  });

  return {
    demo: false,

    async login() {
      const r = await login();
      void flush();
      return { me: r.user, startParam: r.startParam };
    },

    diary: ({ year, limit }) => call('GET', `/me/diary?limit=${limit}${year ? `&year=${year}` : ''}`),
    search: (q, kind) => call('GET', `/search?kind=${kind}&q=${encodeURIComponent(q)}`),
    bookSearch: (q) => call('GET', `/books/search?q=${encodeURIComponent(q)}`),
    addBook: (refs) => call('POST', '/books', refs),
    addOwnBook: (b) => call('POST', '/books/own', b),
    books: () => call('GET', '/me/books'),
    setBook: async (id, p) => {
      await call('PUT', `/me/books/${id}`, p);
    },
    markBook: async (id, p) => {
      await call('PATCH', `/me/books/${id}`, p);
    },
    removeBook: (id) => call('DELETE', `/me/books/${id}`),
    async setCover(id, photo) {
      const fd = new FormData();
      fd.append('file', photo, 'cover.jpg');
      await call('POST', `/me/books/${id}/cover`, fd);
    },
    dropCover: async (id) => {
      await call('DELETE', `/me/books/${id}/cover`);
    },
    addTmdb: (id, kind) => call('POST', kind === 'series' ? `/series/tmdb/${id}` : `/works/tmdb/${id}`),
    work: (id) => call('GET', `/works/${id}`),

    peers: async (id) => (await call<{ steps: WorkLite[][] }>('GET', `/works/${id}/peers`)).steps,
    patchEntry: async (id, p) => {
      await call('PATCH', `/entries/${id}`, p);
    },

    async createEntry(entry, show) {
      try {
        return await call<EntryResult>('POST', '/entries', entry);
      } catch (e) {
        if (!isPassing(e)) throw e;
        outbox.add(entry, show);
        void flush();
        return { id: null, queued: true, percentile: null, label: null, scale: null };
      }
    },

    pendingDiary() {
      return outbox.list().map(({ entry, title, poster, kind, at, refused }) => ({
        id: entry.clientId,
        workId: entry.workId,
        kind,
        title,
        year: null,
        poster,
        watchedOn: entry.watchedOn,
        rating: entry.rating,
        rewatch: entry.rewatch,
        liked: entry.liked,
        inCinema: entry.inCinema,
        hasReview: !!entry.review,
        createdAt: at,
        pending: true,
        refused,
      }));
    },
    retryPending(clientId) {
      outbox.retry(clientId);
      void flush();
    },

    async deleteEntry(id, forget = false) {
      // запись ещё в очереди — просто убираем из очереди
      if (outbox.has(id)) return outbox.remove(id), { trash: null };
      return call('DELETE', `/entries/${id}${forget ? '?forget=1' : ''}`);
    },

    want: () => call('GET', '/me/want'),
    setWant: async (workId, on) => {
      await call(on ? 'PUT' : 'DELETE', `/me/want/${workId}`);
    },
    used: async (what) => {
      await call('POST', '/me/used', { what });
    },
    createPair: () => call('POST', '/pairs'),
    pair: (code) => call('GET', `/pairs/${code}`),
    joinPair: (code) => call('POST', `/pairs/${code}/join`),
    popular: () => call('GET', '/popular'),
    afisha: () => call('GET', '/afisha'),
    hotBooks: () => call('GET', '/books/hot'),
    adapted: (id) => call('GET', `/works/${id}/adapted`),
    facts: (id) => call('GET', `/works/${id}/facts`),
    person: (id) => call('GET', `/persons/${id}`),
    setReview: async (id, r) => {
      await call('PUT', `/entries/${id}/review`, r);
    },
    dropReview: (id) => call('DELETE', `/entries/${id}/review`),
    trash: {
      all: (offset) => call('GET', `/me/trash?offset=${offset}`),
      restore: (id) => call('POST', `/me/trash/${id}/restore`),
      clear: () => call('DELETE', '/me/trash'),
    },
    setGoal: (year, books) => call('PUT', '/me/goal', { year, books }),
    notes: {
      all: (offset) => call('GET', `/me/notes?offset=${offset}`),
      of: (work) => call('GET', `/me/notes?work=${work}`),
      put: (id, n) => call('PUT', `/me/notes/${id}`, n),
      remove: (id) => call('DELETE', `/me/notes/${id}`),
    },
    series: {
      popular: () => call('GET', '/series/popular'),
      mine: () => call('GET', '/me/series'),
      of: (id) => call('GET', `/works/${id}/episodes`),
      mark: (id, m) => call('PUT', `/works/${id}/episodes`, m),
      status: (id, status) => call('PUT', `/works/${id}/watching`, { status }),
      rate: (id, e, rating) => call('PUT', `/works/${id}/episodes/${e}/rating`, { rating }),
      rateSeason: (id, n, rating) => call('PUT', `/works/${id}/seasons/${n}/rating`, { rating }),
      days: (year) => call('GET', `/me/series/days?year=${year}`),
    },
    quiz: {
      get: () => call('GET', '/quiz'),
      answer: (day, n, pick) => call('POST', '/quiz', { day, n, pick }),
      link: () => call('GET', '/quiz/link'),
    },
    lists: {
      mine: (work) => call('GET', `/me/lists${work ? `?work=${work}` : ''}`),
      get: (id) => call('GET', `/lists/${id}`),
      create: (f, workId) => call('POST', '/me/lists', { ...f, workId }),
      edit: (id, f) => call('PATCH', `/lists/${id}`, f),
      remove: (id) => call('DELETE', `/lists/${id}`),
      restore: (id) => call('POST', `/lists/${id}/restore`),
      put: (id, workId, on) => call(on ? 'PUT' : 'DELETE', `/lists/${id}/items/${workId}`),
      order: (id, ids, removed) => call('PUT', `/lists/${id}/order`, { ids, removed }),
      link: (id) => call('GET', `/lists/${id}/link`),
    },
    splices: {
      mine: () => call('GET', '/splices'),
      rivals: () => call('GET', '/splices/rivals'),
      start: (film, handle) => call('POST', '/splices', { film, handle }),
      get: (code) => call('GET', `/splices/${code}`),
      join: (code) => call('POST', `/splices/${code}/join`),
      move: (code, film) => call('POST', `/splices/${code}/moves`, { film }),
      hint: (code) => call('POST', `/splices/${code}/hint`),
      end: (code) => call('POST', `/splices/${code}/end`),
    },
    events: {
      all: () => call('GET', '/events'),
      get: (id) => call('GET', `/events/${id}`),
      rsvp: (id, status) => call('PUT', `/events/${id}/rsvp`, { status }),
      create: (f) => call('POST', '/events', f),
      edit: (id, f) => call('PUT', `/events/${id}`, f),
      cancel: (id) => call('DELETE', `/events/${id}`),
      organizer: () => call('GET', '/me/organizer'),
      askOrganizer: (about) => call('POST', '/me/organizer', { about }),
    },
    clubs: {
      all: () => call('GET', '/clubs'),
      get: (id) => call('GET', `/clubs/${id}`),
      create: (f) => call('POST', '/clubs', f),
      edit: (id, f) => call('PUT', `/clubs/${id}`, f),
      remove: (id) => call('DELETE', `/clubs/${id}`),
      restore: (id) => call('POST', `/clubs/${id}/restore`),
      join: (id, on) => call(on ? 'PUT' : 'DELETE', `/clubs/${id}/member`),
      poll: (id, works, days) => call('POST', `/clubs/${id}/polls`, { works, days }),
      vote: (id, workId) => call('PUT', `/polls/${id}/vote`, { workId }),
      closePoll: (id) => call('POST', `/polls/${id}/close`),
    },
    dating: {
      me: () => call('GET', '/dating'),
      save: (f) => call('PUT', '/dating/profile', f),
      leave: () => call('DELETE', '/dating/profile'),
      cards: () => call('GET', '/dating/cards'),
      answer: (id, interested) => call('PUT', `/dating/cards/${id}`, { interested }),
      undo: (id) => call('DELETE', `/dating/cards/${id}`),
      matches: () => call('GET', '/dating/matches'),
      share: (id, p) => call('PUT', `/dating/matches/${id}/share`, p),
      part: (id) => call('DELETE', `/dating/matches/${id}`),
      report: (id, reason) => call('POST', `/dating/cards/${id}/report`, { reason }),
    },
    people: {
      me: () => call('GET', '/me/social'),
      save: (p) => call('PUT', '/me/social', p),
      link: () => call('GET', '/me/social/link'),
      find: (q) => call('GET', `/people?q=${encodeURIComponent(q)}`),
      page: (h) => call('GET', `/people/${h}`),
      diary: (h, offset) => call('GET', `/people/${h}/diary?offset=${offset}`),
      reviews: (h, offset) => call('GET', `/people/${h}/reviews?offset=${offset}`),
      films: (h, offset) => call('GET', `/people/${h}/films?offset=${offset}`),
      side: (h, side, offset) => call('GET', `/people/${h}/${side}?offset=${offset}`),
      follow: (h, on) => call(on ? 'PUT' : 'DELETE', `/people/${h}/follow`),
      block: (h) => call('PUT', `/people/${h}/block`),
      unblock: (h) => call('DELETE', `/me/blocks/${h}`),
      blocked: () => call('GET', '/me/blocks'),
      feed: (offset) => call('GET', `/feed?offset=${offset}`),
      lists: (h) => call('GET', `/people/${h}/lists`),
      ofWork: (id) => call('GET', `/works/${id}/people`),
      review: (id) => call('GET', `/reviews/${id}`),
      like: (id, on) => call(on ? 'PUT' : 'DELETE', `/reviews/${id}/like`),
      comment: (id, body) => call('POST', `/reviews/${id}/comments`, { body }),
      dropComment: (id) => call('DELETE', `/comments/${id}`),
      notices: () => call('GET', '/me/notices'),
      seen: () => call('PUT', '/me/notices/seen'),
      report: (what, reason) => call('POST', '/people/reports', { ...what, reason }),
    },
    profile: () => call('GET', '/me/profile'),
    countries: () => call('GET', '/me/countries'),
    setFavorites: async (ids) => {
      await call('PUT', '/me/favorites', { ids });
    },
    films(q, offset) {
      const p = new URLSearchParams({ sort: q.sort, offset: String(offset) });
      for (const k of ['rating', 'min', 'maxMin', 'country', 'limit'] as const) if (q[k] != null) p.set(k, String(q[k]));
      for (const k of ['liked', 'again'] as const) if (q[k]) p.set(k, '1');
      return call('GET', `/me/films?${p}`);
    },
    reviews: (offset) => call('GET', `/me/reviews?offset=${offset}`),
    scale: (kind = 'film') => call('GET', `/me/scale?kind=${kind}`),
    recap: (year) => call('GET', `/me/year?year=${year}&today=${today()}`),
    sendPicture: async (kind, jpeg) => {
      await call('POST', `/me/picture?kind=${kind}`, jpegForm(jpeg));
    },
    putStory: (kind, jpeg) => call('POST', `/me/story?kind=${kind}`, jpegForm(jpeg)),
    importFile(file) {
      // больше сервер не примет: у Vercel предел на запрос 4,5 МБ
      if (file.size > 4_300_000) return Promise.reject(new Error(tr('Файл больше 4 МБ. Проверь, что это ZIP из Letterboxd, а не другой архив')));
      const fd = new FormData();
      fd.append('file', file, file.name);
      return call('POST', '/imports', fd);
    },
    setLang: async (l) => {
      await call('PATCH', '/me/settings', { lang: l === 'uz' ? 'uz-latn' : l });
    },
    exportData: async () => {
      await call('POST', '/me/export');
    },
    deleteMe: async () => {
      await call('DELETE', '/me');
      await forgetKept(String(tg?.initDataUnsafe.user?.id ?? 0));
    },
    sendFault: async (f) => {
      await call('POST', '/faults', f);
    },
    importStatus: (id) => call('GET', `/imports/${id}`),
    openMovedLists: (id) => call('POST', `/imports/${id}/lists/open`),
  };
}
