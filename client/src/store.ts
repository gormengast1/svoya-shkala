import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

// Счётчик изменений: после записи или «Хочу» экраны перечитывают данные.
let tick = 0;
const subs = new Set<() => void>();
export function bump() {
  tick++;
  for (const s of subs) s();
}
export function useTick() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => tick,
  );
}

// Загрузка данных: показываем прошлый ответ, пока идёт новый (без мигания скелетом).
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const t = useTick();
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const [n, setN] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fnRef.current().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error) => alive && setState((s) => ({ data: s.data, error, loading: false })),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, t, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { ...state, reload };
}
