import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { inTelegram, tg, hasSecondaryButton, haptic } from './tg.ts';

// «Хром»: кнопка «Назад» и нижние кнопки. В Telegram это BackButton, MainButton и
// SecondaryButton; в браузере те же кнопки рисует <FallbackBar/>.
// Экраны и листы кладут слой; действует верхний слой (лист перекрывает экран).

export interface ButtonSpec {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  progress?: boolean;
  tone?: 'ink'; // цвета текста вместо фирменного: на экранах, где цвет даёт постер
}

interface Layer {
  id: string;
  back: (() => void) | null;
  main: ButtonSpec | null;
  secondary: ButtonSpec | null;
}

let layers: Layer[] = [];
const subs = new Set<() => void>();
let version = 0;

const top = () => layers[layers.length - 1] ?? null;

function emit() {
  version++;
  for (const s of subs) s();
  applyTelegram();
}

function upsert(l: Layer) {
  const i = layers.findIndex((x) => x.id === l.id);
  if (i === -1) layers = [...layers, l];
  else layers = layers.map((x) => (x.id === l.id ? l : x));
  emit();
}

function remove(id: string) {
  layers = layers.filter((x) => x.id !== id);
  emit();
}

// ── Telegram ─────────────────────────────────────────
export interface ButtonColors {
  surface: string;
  text: string;
  bg: string;
}
const TOMATO = '#FF5A3C';
const ON = '#161615';
let colors: ButtonColors = { surface: '#FFFDF7', text: '#161615', bg: '#F4F1E8' };
export function setButtonColors(c: ButtonColors) {
  colors = c;
  applyTelegram();
}

// Один постоянный обработчик на кнопку: он зовёт то, что сейчас в верхнем слое.
const onBack = () => top()?.back?.();
const onMain = () => {
  const m = top()?.main;
  if (m && !m.disabled && !m.progress) {
    haptic.tap();
    m.onClick();
  }
};
const onSecondary = () => {
  const s = top()?.secondary;
  if (s && !s.disabled) {
    haptic.tap();
    s.onClick();
  }
};

let wired = false;
function applyTelegram() {
  if (!tg || !inTelegram) return;
  if (!wired) {
    tg.BackButton.onClick(onBack);
    tg.MainButton.onClick(onMain);
    if (hasSecondaryButton) tg.SecondaryButton!.onClick(onSecondary);
    wired = true;
  }
  const t = top();
  if (t?.back) tg.BackButton.show();
  else tg.BackButton.hide();

  const m = t?.main;
  if (m) {
    tg.MainButton.setParams({
      text: m.text,
      color: m.tone === 'ink' ? colors.text : TOMATO,
      text_color: m.tone === 'ink' ? colors.bg : ON,
      is_active: !m.disabled, is_visible: true });
    if (m.progress) tg.MainButton.showProgress(false);
    else tg.MainButton.hideProgress();
  } else {
    tg.MainButton.hideProgress();
    tg.MainButton.setParams({ is_visible: false });
  }

  if (hasSecondaryButton) {
    const s = t?.secondary;
    tg.SecondaryButton!.setParams(
      s
        ? { text: s.text, color: colors.surface, text_color: colors.text, is_active: !s.disabled, is_visible: true, position: 'left' }
        : { is_visible: false },
    );
  }
}

// ── Хуки ─────────────────────────────────────────────
export function useChrome(opts: { back?: (() => void) | null; main?: ButtonSpec | null; secondary?: ButtonSpec | null }) {
  const id = useId();
  // свежие колбэки без перерегистрации слоя на каждый рендер
  const ref = useRef(opts);
  ref.current = opts;
  const { back, main, secondary } = opts;

  useEffect(() => {
    upsert({
      id,
      back: back ? () => ref.current.back?.() : null,
      main: main ? { ...main, onClick: () => ref.current.main?.onClick() } : null,
      secondary: secondary ? { ...secondary, onClick: () => ref.current.secondary?.onClick() } : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!back, main?.text, main?.disabled, main?.progress, !!main, secondary?.text, secondary?.disabled, !!secondary]);

  useEffect(() => () => remove(id), [id]);
}

function useTop() {
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => version,
  );
  return top();
}

// В браузере: «Назад» сверху и кнопки снизу — как будет в Telegram.
export function FallbackTop() {
  const t = useTop();
  if (inTelegram || !t?.back) return null;
  return (
    <button className="fb-back" onClick={() => t.back?.()} aria-label="Назад">
      ‹ Назад
    </button>
  );
}

export function FallbackBottom() {
  const t = useTop();
  if (inTelegram) return null;
  const m = t?.main;
  const s = t?.secondary;
  if (!m && !s) return null;
  return (
    <div className="fb-bar">
      {s && (
        <button className="btn btn-quiet" style={{ flex: 1 }} disabled={s.disabled} onClick={s.onClick}>
          {s.text}
        </button>
      )}
      {m && (
        <button className={`btn btn-main${m.tone === 'ink' ? ' ink' : ''}`} style={{ flex: 2 }} disabled={m.disabled || m.progress} onClick={m.onClick}>
          {m.progress ? '…' : m.text}
        </button>
      )}
    </div>
  );
}

// Без SecondaryButton (Telegram старше 7.10) второе действие показываем в самом экране.
export const needsInlineSecondary = inTelegram && !hasSecondaryButton;
