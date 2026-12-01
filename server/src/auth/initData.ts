import { createHmac, timingSafeEqual } from 'node:crypto';

// Проверка initData из Telegram Mini App по документации
// core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app:
// secret = HMAC_SHA256(key "WebAppData", bot_token),
// hash   = hex(HMAC_SHA256(key secret, data_check_string)),
// data_check_string — все поля кроме hash, по алфавиту, "key=value" через \n.

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface ValidInitData {
  user: TelegramUser;
  authDate: Date;
  startParam: string | null;
}

export class InitDataError extends Error {
  readonly code: 'missing-hash' | 'bad-signature' | 'expired' | 'no-user';
  constructor(code: InitDataError['code']) {
    super(code);
    this.code = code;
  }
}

export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()]
    .filter(([k]) => k !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

export function signInitData(params: URLSearchParams, botToken: string): string {
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  return createHmac('sha256', secret).update(dataCheckString(params)).digest('hex');
}

export function validateInitData(
  raw: string,
  botToken: string,
  opts: { maxAgeSec?: number; now?: Date } = {},
): ValidInitData {
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash) throw new InitDataError('missing-hash');

  const expected = Buffer.from(signInitData(params, botToken), 'hex');
  const got = Buffer.from(hash, 'hex');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
    throw new InitDataError('bad-signature');
  }

  const authDate = new Date(Number(params.get('auth_date') ?? 0) * 1000);
  const maxAge = opts.maxAgeSec ?? 24 * 3600;
  const now = opts.now ?? new Date();
  if (now.getTime() - authDate.getTime() > maxAge * 1000) throw new InitDataError('expired');

  const userRaw = params.get('user');
  if (!userRaw) throw new InitDataError('no-user');
  const user = JSON.parse(userRaw) as TelegramUser;
  return { user, authDate, startParam: params.get('start_param') };
}
