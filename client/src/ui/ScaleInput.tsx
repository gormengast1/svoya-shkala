import { useRef } from 'react';
import { RATING_STEPS, percentile, percentileLabel, scaleState, stepIndex, total } from '@domain/scale.ts';
import { moveRating } from '@domain/peers.ts';
import { num, plural, rating as fmt } from '../format.ts';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';

// Оценка ставится прямо на графике своих оценок: нажать на столбик, вести пальцем, − и +.
// counts — шкала, где эта оценка уже учтена (saved) или ещё нет (saved = null).
export function ScaleInput({ counts, saved, value, onChange, height = 92 }: {
  counts: number[];
  saved: number | null;
  value: number | null;
  onChange: (v: number | null) => void;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; drag: boolean } | null>(null);
  const now = moveRating(counts, saved, value);
  const max = Math.max(1, ...now);
  const at = value == null ? -1 : stepIndex(value);

  const set = (v: number) => {
    if (v === value) return;
    haptic.select();
    onChange(v);
  };
  const byX = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    return RATING_STEPS[Math.max(0, Math.min(9, Math.floor(((x - r.left) / r.width) * 10)))]!;
  };
  const step = (d: number) => set(at < 0 ? 3 : RATING_STEPS[Math.max(0, Math.min(9, at + d))]!);

  return (
    <div>
      <div
        ref={box}
        className="scale"
        role="group"
        aria-label="Оценка"
        onPointerDown={(e) => (press.current = { x: e.clientX, y: e.clientY, drag: false })}
        onPointerMove={(e) => {
          const p = press.current;
          if (!p) return;
          if (!e.buttons && e.pointerType === 'mouse') return void (press.current = null); // отпустили за краем
          // вертикальное движение — прокрутка: оценку от неё не меняем
          const dx = Math.abs(e.clientX - p.x);
          if (!p.drag && dx > 8 && dx > Math.abs(e.clientY - p.y) * 1.5) {
            p.drag = true;
            box.current!.setPointerCapture(e.pointerId);
          }
          if (p.drag) set(byX(e.clientX));
        }}
        onPointerUp={() => (press.current = null)}
        onPointerCancel={() => (press.current = null)}
        onKeyDown={(e) => {
          const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          step(d);
          (box.current!.children[Math.max(0, Math.min(9, at + d))] as HTMLElement).focus();
        }}
      >
        {RATING_STEPS.map((r, i) => (
          <button
            key={r}
            type="button"
            aria-pressed={i === at}
            aria-label={`Оценка ${fmt(r)}, ${now[i]} ${plural(now[i]!, 'фильм', 'фильма', 'фильмов')}`}
            // после ведения пальцем браузер шлёт ещё и click — по последнему столбику, он уже выбран
            onClick={(e) => set(e.clientX ? byX(e.clientX) : r)}
          >
            <em aria-hidden="true">{now[i]}</em>
            <i style={{ height: Math.max(4, (now[i]! / max) * height) }} />
            {fmt(r)}
          </button>
        ))}
      </div>
      <div className="scale-row">
        <button type="button" aria-label="Оценка ниже" disabled={at === 0} onClick={() => step(-1)}>
          <Icon name="minus" />
        </button>
        <p>{hint(now, value)}</p>
        <button type="button" aria-label="Оценка выше" disabled={at === 9} onClick={() => step(1)}>
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}

export function hint(counts: number[], value: number | null): string {
  if (value == null) return 'Нажми на столбик, чтобы оценить';
  const s = scaleState(counts);
  if (!s.ready) {
    return s.ratingsLeft
      ? `До твоей шкалы ещё ${s.ratingsLeft} ${plural(s.ratingsLeft, 'оценка', 'оценки', 'оценок')}`
      : 'Шкала появится, когда оценки будут разными';
  }
  const label = percentileLabel(percentile(counts, value));
  const same = counts[stepIndex(value)]! - 1;
  const head = label[0]!.toUpperCase() + label.slice(1);
  return same > 0 ? `${head}. С такой же ещё ${num(same)} из ${num(total(counts) - 1)}` : `${head}. Первый фильм с такой оценкой`;
}
