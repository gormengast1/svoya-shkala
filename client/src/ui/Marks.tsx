import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { rating as fmt } from '../format.ts';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';

const HALF = 'M10 1a9 9 0 0 0 0 18z';

// Оценка дисками: целый и половина. Рядом «нравится», пересмотр, рецензия, зал.
export function Marks({ rating, liked, rewatch, review, inCinema, size = 12 }: {
  rating: number | null; liked?: boolean; rewatch?: boolean; review?: boolean; inCinema?: boolean; size?: number;
}) {
  if (rating == null && !liked && !rewatch && !review && !inCinema) return null;
  const say = [rating != null && `оценка ${fmt(rating)}`, liked && 'нравится', rewatch && 'пересмотр', inCinema && 'в зале', review && 'есть рецензия'].filter(Boolean).join(', ');
  return (
    <span className="marks" role="img" aria-label={say}>
      {rating != null &&
        Array.from({ length: Math.ceil(rating) }, (_, i) => (
          <svg key={i} width={i + 0.5 === rating ? size / 2 : size} height={size} viewBox={i + 0.5 === rating ? '0 0 10 20' : '0 0 20 20'} fill="currentColor">
            {i + 0.5 === rating ? <path d={HALF} /> : <circle cx="10" cy="10" r="9" />}
          </svg>
        ))}
      {liked && <Icon name="like-solid" size={size + 3} />}
      {rewatch && <span className="extra"><Icon name="rewatch" size={size + 3} /></span>}
      {inCinema && <span className="extra"><Icon name="ticket" size={size + 3} /></span>}
      {review && <span className="extra"><Icon name="review" size={size + 3} /></span>}
    </span>
  );
}

// Пять дисков: нажать или провести пальцем, половина диска — половина балла.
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
      className="discs"
      role="slider"
      tabIndex={0}
      aria-label="Оценка"
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={value ?? 0}
      aria-valuetext={value == null ? 'без оценки' : fmt(value)}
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
      {[1, 2, 3, 4, 5].map((n) => {
        const v = value ?? 0;
        return (
          <svg key={n} viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="9" fill="var(--raised)" />
            {v >= n ? <circle cx="10" cy="10" r="9" fill="var(--red)" /> : v === n - 0.5 && <path d={HALF} fill="var(--red)" />}
          </svg>
        );
      })}
    </div>
  );
}
