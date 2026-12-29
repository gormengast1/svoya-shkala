import { useEffect, useRef, useState } from 'react';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';

// Кнопка отправки не гаснет. Не хватает чего-то: пишем об этом у поля и ставим туда курсор
export function useMiss() {
  const [miss, setMiss] = useState<{ at: string; text: string; n: number } | null>(null);
  const fields = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (miss) fields.current.get(miss.at)?.focus();
  }, [miss]);
  return {
    miss,
    ok: () => setMiss(null),
    // true — всё на месте
    need(at: string, good: boolean, text: string) {
      if (good) return true;
      haptic.fail();
      setMiss((m) => ({ at, text, n: (m?.n ?? 0) + 1 }));
      return false;
    },
    bind: (at: string) => ({
      ref: (el: HTMLElement | null) => void (el ? fields.current.set(at, el) : fields.current.delete(at)),
      'aria-invalid': miss?.at === at || undefined,
      'aria-describedby': miss?.at === at ? `miss-${at}` : undefined,
    }),
  };
}

export function Miss({ of, at }: { of: ReturnType<typeof useMiss>; at: string }) {
  if (of.miss?.at !== at) return null;
  return <span key={of.miss.n} className="miss" id={`miss-${at}`} role="alert"><Icon name="alert" size={16} />{of.miss.text}</span>;
}
