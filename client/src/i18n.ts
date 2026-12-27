import { TEXTS } from './texts.ts';

// Язык выбран до первого экрана и не меняется, пока приложение открыто: смена языка
// открывает его заново. Поэтому надписи можно переводить и вне компонентов.

export type Lang = 'ru' | 'uz' | 'en';
export const LANGS: (readonly [Lang, string])[] = [['ru', 'Русский'], ['uz', 'Oʻzbekcha'], ['en', 'English']];

const KEY = 'kk.lang';
const known = (l: string | null | undefined): Lang | null => LANGS.find(([x]) => x === l?.slice(0, 2))?.[0] ?? null;

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

// Сначала выбор человека, потом язык его Telegram или браузера
export const lang: Lang = known(saved()) ?? known(globalThis.window?.Telegram?.WebApp?.initDataUnsafe?.user?.language_code ?? globalThis.navigator?.language) ?? 'ru';

// Узбекских названий у большинства фильмов нет, в прокате они идут под русскими
export const titleLang = lang === 'en' ? 'en' : 'ru';

if (globalThis.document) document.documentElement.lang = lang;

// Запомнить язык. true — он другой, приложение надо открыть заново.
export function keepLang(next: string): boolean {
  const l = known(next);
  if (!l || l === lang) return false;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    return false;
  }
  return saved() === l;
}

const COLUMN = { en: 0, uz: 1 } as const;

// «{0}» в тексте заменяются значениями по порядку. Нет перевода: останется русский.
export function tr(text: string, ...values: (string | number | undefined)[]): string {
  const s = (lang === 'ru' ? null : TEXTS[text]?.[COLUMN[lang]]) ?? text;
  return s.replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)] ?? ''));
}

// Готовая фраза с сервера: числа внутри неё в словаре записаны как {0}
export function trReady(text: string): string {
  if (lang === 'ru' || TEXTS[text]) return tr(text);
  const values: string[] = [];
  const key = text.replace(/\d+/g, (n) => `{${values.push(n) - 1}}`);
  return TEXTS[key] ? tr(key, ...values) : text;
}
