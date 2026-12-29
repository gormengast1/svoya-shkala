import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { keep } from './kept.ts';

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

// Есть ли связь с сервером: по последнему запросу, а не по значку телефона, тот про сервер не знает
let linked = true;
const links = new Set<() => void>();
export function setLinked(on: boolean) {
  if (linked === on) return;
  linked = on;
  for (const s of links) s();
}
export const useLinked = () => useSyncExternalStore((cb) => (links.add(cb), () => links.delete(cb)), () => linked);

// Загрузка данных: показываем прошлый ответ, пока идёт новый (без мигания скелетом).
// С key ответ помнится и после ухода с экрана: вкладки открываются сразу, а не скелетом.
const kept = new Map<string, unknown>();
// Ответы из телефона. То, что уже пришло с сервера, не трогаем: оно новее
export function restore(old: Map<string, unknown>) {
  for (const [key, data] of old) if (!kept.has(key)) kept.set(key, data);
}
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], key?: string) {
  const t = useTick();
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: (key && (kept.get(key) as T)) || null, error: null, loading: true });
  const [n, setN] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fnRef.current().then(
      (data) => {
        if (key) {
          kept.set(key, data);
          keep(key, data);
        }
        if (alive) setState({ data, error: null, loading: false });
      },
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
