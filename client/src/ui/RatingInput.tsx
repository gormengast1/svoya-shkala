import { useRef } from 'react';
import { haptic } from '../tg.ts';
import { rating as fmt } from '../format.ts';

// 10 сегментов = полузвёзды. Ведёшь пальцем — оценка меняется с хаптикой.
// Нажать на ту же оценку ещё раз — снять её (запись без оценки).
export function RatingInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const startVal = useRef<number | null>(null);
  const moved = useRef(false);

  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    const i = Math.min(9, Math.max(0, Math.floor(((x - r.left) / r.width) * 10)));
    return (i + 1) / 2;
  };
  const set = (v: number | null) => {
    if (v !== value) {
      haptic.select();
      onChange(v);
    }
  };

  return (
    <div
      ref={ref}
      className="rate"
      role="slider"
      tabIndex={0}
      aria-label="Оценка"
      aria-valuemin={0.5}
      aria-valuemax={5}
      aria-valuenow={value ?? undefined}
      aria-valuetext={value == null ? 'без оценки' : `${fmt(value)} из 5`}
      onPointerDown={(e) => {
        ref.current!.setPointerCapture(e.pointerId);
        dragging.current = true;
        moved.current = false;
        startVal.current = value;
        const v = at(e.clientX);
        if (v !== value) set(v);
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const v = at(e.clientX);
        if (v !== value) {
          moved.current = true;
          set(v);
        }
      }}
      onPointerUp={(e) => {
        dragging.current = false;
        // короткое нажатие на уже выбранную оценку — снять
        if (!moved.current && startVal.current != null && at(e.clientX) === startVal.current) set(null);
      }}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={(e) => {
        const v = value ?? 0;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(Math.min(5, v + 0.5));
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(v <= 0.5 ? null : v - 0.5);
        else if (e.key === 'Backspace' || e.key === 'Delete') set(null);
        else return;
        e.preventDefault();
      }}
    >
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={value != null && i < value * 2 ? 'on' : ''} />
      ))}
    </div>
  );
}
