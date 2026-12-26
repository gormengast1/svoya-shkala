import { useSyncExternalStore } from 'react';

// Тёмная тема одним источником: класс .dark ставит App по теме Telegram, экраны на неё подписаны.
let dark = false;
const subs = new Set<() => void>();

export function setDark(v: boolean) {
  document.documentElement.classList.toggle('dark', v);
  if (v === dark) return;
  dark = v;
  for (const s of subs) s();
}
export const useDark = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => dark,
  );
