import { useCallback, useEffect, useRef, useState } from 'react';
import { useTick } from '../store.ts';
import { tr } from '../i18n.ts';
import { useShownMark } from '../place.ts';

interface Page<T> { items: T[]; next: number | null; total?: number }

// Длинный список: следующая страница грузится, когда до конца остаётся экран.
// После записи или правки перечитываем столько, сколько уже показано: место прокрутки не теряется.
export function usePages<T>(load: (offset: number) => Promise<Page<T>>, deps: unknown[]) {
  const tick = useTick();
  const [s, setS] = useState<{ items: T[] | null; next: number | null; total: number; error: unknown }>({ items: null, next: null, total: 0, error: null });
  const fn = useRef(load);
  fn.current = load;
  const run = useRef(0);
  const busy = useRef(false);
  const shown = useRef(0);
  shown.current = s.items?.length ?? 0;
  const [again, setAgain] = useState(0);

  const mark = useShownMark();
  const place = useRef(mark);
  place.current = mark;
  const first = useRef(0); // размер первой страницы

  const key = JSON.stringify(deps);
  const lastKey = useRef(key);
  useEffect(() => {
    const me = ++run.current;
    const fresh = lastKey.current !== key;
    lastKey.current = key;
    if (fresh) setS({ items: null, next: null, total: 0, error: null });
    const want = fresh ? 1 : Math.max(1, shown.current || place.current.was);
    busy.current = true;
    void (async () => {
      try {
        const items: T[] = [];
        let page: Page<T>;
        let at: number | null = 0;
        do {
          page = await fn.current(at);
          if (at === 0) first.current = page.items.length;
          items.push(...page.items);
          at = page.next;
        } while (at != null && items.length < want);
        if (me === run.current) setS({ items, next: at, total: page.total ?? items.length, error: null });
        if (me === run.current) place.current.put(items.length, first.current);
      } catch (error) {
        if (me === run.current) setS((x) => ({ ...x, error }));
      } finally {
        if (me === run.current) busy.current = false;
      }
    })();
  }, [key, tick, again]);

  const more = useCallback(async () => {
    if (busy.current || s.next == null) return;
    busy.current = true;
    const me = run.current;
    try {
      const p = await fn.current(s.next);
      if (me === run.current) setS((x) => ({ items: [...(x.items ?? []), ...p.items], next: p.next, total: p.total ?? x.total, error: null }));
      if (me === run.current) place.current.put(shown.current + p.items.length, first.current);
    } catch (error) {
      if (me === run.current) setS((x) => ({ ...x, error }));
    } finally {
      if (me === run.current) busy.current = false;
    }
  }, [s.next]);

  // метка в конце списка: видна или близко — грузим дальше
  const seen = useRef<IntersectionObserver | null>(null);
  const end = useCallback(
    (el: HTMLElement | null) => {
      seen.current?.disconnect();
      if (!el) return;
      seen.current = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && void more(), { root: el.closest('.screen'), rootMargin: '800px' });
      seen.current.observe(el);
    },
    [more],
  );

  const tail =
    s.next == null || !s.items ? null : s.error ? (
      <button className="btn" onClick={() => void more()}>{tr('Не загрузилось. Загрузить ещё раз')}</button>
    ) : (
      <div ref={end} className="note center" role="status">{tr('Загружаем ещё')}</div>
    );
  return { ...s, tail, reload: () => setAgain((n) => n + 1) };
}
