import { createHmac, timingSafeEqual } from 'node:crypto';

// Короткий токен сессии после входа через initData (позже — Telegram Login в мобилке).
// Формат: base64url(JSON) + "." + base64url(HMAC). Без сторонних библиотек.

export interface Session {
  uid: string; // id пользователя в нашей базе
  exp: number; // unix-время, секунды
}

const TTL_SEC = 7 * 24 * 3600;

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function issueSession(uid: string, secret: string, now = Date.now()): string {
  const s: Session = { uid, exp: Math.floor(now / 1000) + TTL_SEC };
  const payload = Buffer.from(JSON.stringify(s)).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function readSession(token: string, secret: string, now = Date.now()): Session | null {
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  const a = Buffer.from(mac);
  const b = Buffer.from(sign(payload, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
    if (typeof s.uid !== 'string' || s.exp * 1000 < now) return null;
    return s;
  } catch {
    return null;
  }
}
