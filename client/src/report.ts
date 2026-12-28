import { api } from './api/index.ts';
import { ApiError } from './api/types.ts';

// Сбои приложения уходят на свой сервер: что сломалось, на каком экране, в какой версии.
// Без названий фильмов, рецензий и адресов. Одинаковый сбой за один запуск шлём один раз.
declare const __VERSION__: string;

const MAX = 10;
const sent = new Set<string>();
let screen = 'start';

// Пока открыта книга и чуть после, в тексте ошибки может оказаться её кусок. Отправляем
// заранее заданную фразу, а из стека только места в коде.
let bookUntil = 0;
export function setScreen(name: string) {
  if (screen === 'reader' && name !== 'reader') bookUntil = Date.now() + 10_000;
  screen = name;
}
const placesOnly = (stack = '') => stack.match(/[\w.-]+\.[jt]sx?:\d+:\d+/g)?.slice(0, 6).join('\n') ?? null;

export function report(error: unknown, crash = false) {
  // нет связи или понятный отказ сервера: человек это уже увидел, а сервер знает сам
  if (error instanceof ApiError || /^(Error: )?Нет связи/.test(String(error))) return;
  const raw = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 1000);
  // чужой скрипт без подробностей и безобидное предупреждение браузера
  if (/^Script error|ResizeObserver loop/.test(raw)) return;
  const book = screen === 'reader' || Date.now() < bookUntil;
  const message = book && !raw.startsWith('Читалка: ') ? 'Читалка: сбой внутри движка' : raw;
  const key = `${screen}|${message}`;
  if (sent.has(key) || sent.size >= MAX) return;
  sent.add(key);
  const stack = error instanceof Error ? (book ? placesOnly(error.stack) : (error.stack?.slice(0, 4000) ?? null)) : null;
  api.sendFault({ crash, screen, message, stack, version: __VERSION__ }).catch(() => {});
}

export function watchFaults() {
  window.addEventListener('error', (e) => report(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
}
