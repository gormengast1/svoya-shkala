// Обёртка над Telegram WebApp (telegram-web-app.js из index.html).
// Вне Telegram (браузер, разработка) всё работает: кнопки рисуем сами, хаптики молчат.

import { tr } from './i18n.ts';

type Haptic = {
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  notificationOccurred(type: 'error' | 'success' | 'warning'): void;
  selectionChanged(): void;
};

export type BottomButton = {
  setParams(p: { text?: string; color?: string; text_color?: string; is_active?: boolean; is_visible?: boolean; has_shine_effect?: boolean; position?: 'left' | 'right' | 'top' | 'bottom' }): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  showProgress(leaveActive?: boolean): void;
  hideProgress(): void;
};

type WebApp = {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; is_premium?: boolean; first_name: string; last_name?: string; language_code?: string } };
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  isExpanded?: boolean;
  isVersionAtLeast(v: string): boolean;
  ready(): void;
  expand(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor(c: string): void;
  setBackgroundColor(c: string): void;
  setBottomBarColor?(c: string): void;
  onEvent(e: string, cb: () => void): void;
  offEvent(e: string, cb: () => void): void;
  MainButton: BottomButton;
  SecondaryButton?: BottomButton;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: Haptic;
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  close(): void;
  shareToStory?(url: string, p?: { text?: string; widget_link?: { url: string; name?: string } }): void;
  showConfirm?(msg: string, cb: (ok: boolean) => void): void;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export const tg: WebApp | null = window.Telegram?.WebApp ?? null;

// В Telegram, только если есть подписанные initData. Иначе — браузер.
export const inTelegram = !!tg?.initData;

const atLeast = (v: string) => !!tg && tg.isVersionAtLeast(v);

export const hasSecondaryButton = inTelegram && atLeast('7.10') && !!tg?.SecondaryButton;

// Куда вести при открытии: ссылка t.me/bot/app?startapp=film_… или кнопка бота с ?startapp=…
export function startParam(): string | null {
  const fromTg = tg?.initDataUnsafe.start_param;
  if (fromTg) return fromTg;
  const q = new URLSearchParams(location.search);
  return q.get('startapp') ?? q.get('tgWebAppStartParam');
}

export function colorScheme(): 'light' | 'dark' {
  if (tg && inTelegram) return tg.colorScheme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// Шапка и низ Telegram в цвет фона приложения, чтобы окно было одним листом.
export function paintChrome(top: string, bottom = top) {
  if (!tg || !inTelegram) return;
  try {
    tg.setHeaderColor(top);
    tg.setBackgroundColor(bottom);
    if (atLeast('7.10')) tg.setBottomBarColor?.(bottom);
  } catch {
    /* старый клиент: оставим цвета Telegram */
  }
}

export function boot(onTheme: () => void) {
  if (!tg) return;
  tg.ready();
  tg.expand();
  // свайп вниз по списку не должен закрывать приложение
  if (atLeast('7.7')) tg.disableVerticalSwipes?.();
  tg.onEvent('themeChanged', onTheme);
  tg.onEvent('viewportChanged', fit);
  window.addEventListener('resize', fit);
  // вернулись после сворачивания: окно могло прийти неразвёрнутым, а тема смениться без события
  onReturn(() => {
    if (tg?.isExpanded === false) tg.expand();
    fit();
    onTheme();
  });
}

// Пока приложение свёрнуто, Telegram иногда сообщает высоту 0, и экран остаётся пустым.
// Такому числу не верим и берём высоту самого окна
function fit() {
  const root = document.documentElement;
  const h = parseFloat(root.style.getPropertyValue('--tg-viewport-stable-height'));
  root.toggleAttribute('data-own-h', h < 200);
}

// Приложение снова на экране. Telegram сообщает об этом сам, браузер — видимостью страницы
export function onReturn(cb: () => void): () => void {
  const seen = () => void (document.hidden || cb());
  document.addEventListener('visibilitychange', seen);
  tg?.onEvent('activated', seen);
  return () => {
    document.removeEventListener('visibilitychange', seen);
    tg?.offEvent('activated', seen);
  };
}

export const haptic = {
  tap: () => tg?.HapticFeedback?.impactOccurred('light'),
  select: () => tg?.HapticFeedback?.selectionChanged(),
  ok: () => tg?.HapticFeedback?.notificationOccurred('success'),
  fail: () => tg?.HapticFeedback?.notificationOccurred('error'),
};

export const closeApp = () => tg?.close();

// Редактор историй есть только в Telegram на телефоне
export const hasStories = inTelegram && atLeast('7.8') && !!tg?.shareToStory && /^(ios|android)/.test(tg.platform);

// Ссылку поверх истории Telegram разрешает только с Premium, остальным кладём её в подпись
export function shareStory(url: string, link: string | null) {
  const premium = tg?.initDataUnsafe.user?.is_premium;
  tg?.shareToStory?.(url, link ? (premium ? { widget_link: { url: link, name: tr('Кинокубрик') } } : { text: link }) : undefined);
}

// Окно Telegram «кому отправить» со ссылкой и текстом
export function shareLink(url: string, text: string) {
  openChat(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
}

// Чат, группа или человек: открываем внутри Telegram
export function openChat(url: string) {
  if (tg && inTelegram) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

export function openLink(url: string) {
  if (tg && inTelegram) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}
