import { setButtonColors } from './chrome.tsx';
import { colorScheme, paintChrome } from './tg.ts';

export type Theme = 'auto' | 'light' | 'dark' | 'black';
const KEY = 'kk.theme';

export const getTheme = () => (localStorage.getItem(KEY) as Theme | null) ?? 'auto';
export function setTheme(t: Theme) {
  localStorage.setItem(KEY, t);
  applyTheme();
}

// На iPhone основной текст 17 и растёт вместе с размером, который человек выбрал в системе.
// Все размеры в rem, поэтому достаточно корня. В других системах корень берёт из браузера.
export function applyTextSize() {
  if (!CSS.supports('-webkit-touch-callout', 'none') || !document.body) return;
  const probe = document.createElement('span');
  probe.style.font = '-apple-system-body';
  document.body.append(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  if (px) document.documentElement.style.fontSize = `${Math.min(34, Math.max(16, px))}px`;
}

// Насколько крупнее обычного рецензии и цитаты. Остальные надписи растут вместе с системой
export type Read = '1' | '1.25' | '1.5';
const READ = 'kk.read';
export const getRead = () => (localStorage.getItem(READ) as Read | null) ?? '1';
export function setRead(r: Read) {
  localStorage.setItem(READ, r);
  applyRead();
}
export const applyRead = () => document.documentElement.style.setProperty('--read', getRead());

export function applyTheme() {
  const t = getTheme();
  // Чёрная — та же тёмная, только фон чистый чёрный: на OLED такие точки не светятся
  document.documentElement.dataset.theme = t === 'auto' ? colorScheme() : t === 'black' ? 'dark' : t;
  document.documentElement.toggleAttribute('data-black', t === 'black');
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  paintChrome(v('--bg'), v('--surface'));
  setButtonColors({ surface: v('--surface'), text: v('--ink'), main: v('--accent'), onMain: v('--on') });
}
