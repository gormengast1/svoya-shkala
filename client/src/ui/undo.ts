import { api, type Gone } from '../api/index.ts';
import { tr } from '../i18n.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import type { useToast } from './Toast.tsx';

// Кнопка «Вернуть» в тосте. Не успел нажать: то же самое лежит в «Недавно удалённом»
export function undoWith(toast: ReturnType<typeof useToast>, back: () => Promise<unknown>) {
  return {
    text: tr('Вернуть'),
    onClick: () => void back().then(
      () => (haptic.select(), bump()),
      (e) => (haptic.fail(), toast({ bad: true, text: e instanceof Error && e.message ? e.message : tr('Не получилось вернуть') })),
    ),
  };
}

// gone — ответ удаления, у нескольких записей их несколько
export function undoGone(toast: ReturnType<typeof useToast>, gone: unknown) {
  const ids = [gone].flat().flatMap((g) => (g as Gone | undefined)?.trash ?? []);
  return ids.length ? undoWith(toast, async () => { for (const id of ids) await api.trash.restore(id); }) : undefined;
}
