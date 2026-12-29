import { useState } from 'react';
import { tg } from './tg.ts';

// Начатый текст: лист закрыли случайно, запрос не прошёл или Telegram выгрузил приложение, а слова остались.
// Держим последние двадцать, у каждого аккаунта свои.
const KEY = `kk.drafts.${tg?.initDataUnsafe.user?.id ?? 0}`;
const MAX = 20;
type Saved = [id: string, text: string][];

function all(): Saved {
  try {
    const old = localStorage.getItem('kk.draft'); // до 29.12.2026 черновик был один
    if (old) {
      const { id, text } = JSON.parse(old) as { id: string; text: string };
      localStorage.setItem(KEY, JSON.stringify([[id, text]]));
      localStorage.removeItem('kk.draft');
    }
    const d: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(d) ? (d as Saved) : [];
  } catch {
    return [];
  }
}
export const draft = {
  get: (id: string): string | undefined => all().find(([k]) => k === id)?.[1],
  set(id: string, text: string | null) {
    try {
      const rest = all().filter(([k]) => k !== id);
      localStorage.setItem(KEY, JSON.stringify(text == null ? rest : [[id, text], ...rest].slice(0, MAX)));
    } catch {
      /* хранилище закрыто или полно: просто без черновика */
    }
  },
};

// Поле с черновиком. saved — что лежит на сервере; restored — открыли с правкой, которую не сохранили
export function useDraft(id: string, saved = '') {
  const [text, setText] = useState(() => draft.get(id) ?? saved);
  const [restored, setRestored] = useState(() => (draft.get(id) ?? saved) !== saved);
  const set = (t: string) => {
    draft.set(id, t === saved ? null : t);
    setText(t);
  };
  return {
    text,
    set,
    restored,
    reset: () => (set(saved), setRestored(false)),
    done: () => draft.set(id, null),
  };
}
