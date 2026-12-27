import type { FastifyInstance } from 'fastify';
import { ApiError } from './app.ts';

// Сколько запросов в минуту можно одному человеку. Обычная работа с приложением сюда не упирается.
// Счёт в памяти процесса: он защищает бесплатные Vercel, Neon и TMDB от зацикленного клиента,
// а не от большой атаки. Дорогое (перенос, число записей) ограничено ещё и по базе.
const PER_MINUTE = { login: 30, heavy: 60, faults: 20, any: 300 };

export function createWindow(now: () => number = Date.now) {
  let minute = 0;
  let hits = new Map<string, number>();
  return (key: string, max: number) => {
    const m = Math.floor(now() / 60_000);
    if (m !== minute) {
      minute = m;
      hits = new Map();
    }
    const n = (hits.get(key) ?? 0) + 1;
    hits.set(key, n);
    return n <= max;
  };
}

export function limitRequests(app: FastifyInstance) {
  const allow = createWindow();
  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/v1/')) return;
    // x-real-ip ставит сам Vercel, подменить его снаружи нельзя
    const ip = String(req.headers['x-real-ip'] ?? req.ip);
    const who = req.userId ?? ip;
    if (req.url.startsWith('/v1/faults') && !allow(`faults:${who}`, PER_MINUTE.faults)) throw new ApiError(429, 'too-many', 'Слишком много запросов подряд. Подожди минуту');
    const ok = req.url.startsWith('/v1/auth/')
      ? allow(`login:${ip}`, PER_MINUTE.login)
      : allow(who, PER_MINUTE.any) && (!/^\/v1\/(search|books|works\/tmdb|imports$|me\/export|me\/year\/picture)/.test(req.url) || allow(`heavy:${who}`, PER_MINUTE.heavy));
    if (!ok) throw new ApiError(429, 'too-many', 'Слишком много запросов подряд. Подожди минуту');
  });
}
