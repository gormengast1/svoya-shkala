import { rating as fmt } from '../format.ts';

const STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

// «Моя шкала»: 10 столбиков от 0,5 до 5, выбранная оценка — томатная.
export function Histogram({ counts, mark, height = 56 }: { counts: number[]; mark?: number | null; height?: number }) {
  const max = Math.max(1, ...counts);
  const W = 329;
  const gap = 4;
  const bw = (W - gap * 9) / 10;
  const markIdx = mark == null ? -1 : Math.round(mark * 2) - 1;
  const label =
    mark == null
      ? 'Твои оценки от 0,5 до 5'
      : `Твои оценки от 0,5 до 5, эта оценка ${fmt(mark)}`;
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {counts.map((n, i) => {
        const h = Math.max(4, (n / max) * height);
        const on = i === markIdx;
        return (
          <rect
            key={STEPS[i]}
            x={i * (bw + gap)}
            y={height - h}
            width={bw}
            height={h}
            rx={4}
            fill={on ? 'var(--tomato)' : 'var(--raised)'}
            stroke={on ? 'var(--ink)' : 'none'}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}
