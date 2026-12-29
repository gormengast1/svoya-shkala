import { useSyncExternalStore } from 'react';

// Ширина окна: телефон, планшет (вкладки сбоку), широкое окно (список и карточка рядом)
const watch = (query: string) => {
  const m = matchMedia(query);
  const sub = (cb: () => void) => (m.addEventListener('change', cb), () => m.removeEventListener('change', cb));
  return () => useSyncExternalStore(sub, () => m.matches);
};
export const useRail = watch('(min-width: 600px)');
export const useWide = watch('(min-width: 960px)');
