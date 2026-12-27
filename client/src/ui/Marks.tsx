import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { rating as fmt } from '../format.ts';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';
import { tr } from '../i18n.ts';

const STAR = 'M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.800 3.100 1.100-6.500L2.600 9.500l6.500-.9z';

// Одна звезда: пустая, половина или целая
function Star({ part, size, empty = true }: { part: 0 | 0.5 | 1; size?: number; empty?: boolean }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {empty && part < 1 && <path d={STAR} fill="var(--track)" />}
      {part === 0.5 && <clipPath id={id}><path d="M0 0h12v24H0z" /></clipPath>}
      {part > 0 && <path d={STAR} fill="currentColor" clipPath={part === 0.5 ? `url(#${id})` : undefined} />}
    </svg>
  );
}
const part = (rating: number, n: number) => (rating >= n ? 1 : rating === n - 0.5 ? 0.5 : 0);

// Оценка звёздами. Рядом «нравится», повтор, рецензия, зал.
export function Marks({ rating, liked, rewatch, review, inCinema, size = 14 }: {
  rating: number | null; liked?: boolean; rewatch?: boolean; review?: boolean; inCinema?: boolean; size?: number;
}) {
  if (rating == null && !liked && !rewatch && !review && !inCinema) return null;
  const say = [rating != null && tr('оценка {0}', fmt(rating)), liked && tr('нравится'), rewatch && tr('повтор'), inCinema && tr('в зале'), review && tr('есть рецензия')].filter(Boolean).join(', ');
  return (
    <span className="marks" role="img" aria-label={say}>
      {rating != null && (
        <span className="stars">
          {Array.from({ length: Math.ceil(rating) }, (_, i) => <Star key={i} part={part(rating, i + 1)} size={size} />)}
        </span>
      )}
      {liked && <Icon name="like" size={size} fill />}
      {rewatch && <Icon name="rewatch" size={size + 1} />}
      {inCinema && <Icon name="ticket" size={size + 1} />}
      {review && <Icon name="review" size={size + 1} />}
    </span>
  );
}

// Пять звёзд: нажать или провести пальцем, половина звезды — половина балла.
export function RateInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null | undefined>(undefined);

  function at(e: PointerEvent) {
    const r = box.current!.getBoundingClientRect();
    const v = Math.min(5, Math.max(0.5, Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2));
    if (v === drag.current) return;
    drag.current = v;
    haptic.select();
    onChange(v);
  }
  function key(e: KeyboardEvent) {
    const v = value ?? 0;
    const next = { ArrowRight: v + 0.5, ArrowUp: v + 0.5, ArrowLeft: v - 0.5, ArrowDown: v - 0.5, Home: 0.5, End: 5 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(next < 0.5 ? null : Math.min(5, next));
  }
  return (
    <div
      ref={box}
      className="rate-in"
      role="slider"
      tabIndex={0}
      aria-label={tr('Оценка')}
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={value ?? 0}
      aria-valuetext={value == null ? tr('без оценки') : fmt(value)}
      onKeyDown={key}
      onPointerDown={(e) => {
        drag.current = undefined;
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => e.buttons > 0 && drag.current !== undefined && at(e)}
      onTouchEnd={(e) => e.preventDefault()} // без «клика» вдогонку: он бьёт в то, что оказалось под пальцем
      onPointerUp={() => (drag.current = undefined)}
      onPointerCancel={() => (drag.current = undefined)}
    >
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} part={part(value ?? 0, n)} />)}
    </div>
  );
}
