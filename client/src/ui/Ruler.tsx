import { dec, span } from '../format.ts';
import { tr } from '../i18n.ts';

const MAX = 180;
const x = (m: number) => (m / MAX) * 350;
const TICKS = Array.from({ length: MAX / 5 + 1 }, (_, i) => i * 5);

// Линейка свободного времени: деление — 5 минут. Без onChange это картинка на главной.
export function Ruler({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <span className="rul">
      <svg viewBox={`0 0 354 ${onChange ? 80 : 62}`} aria-hidden="true">
        {TICKS.map((m) => {
          const big = m % 30 === 0;
          return <rect key={m} x={x(m)} y={big ? 8 : 22} width={4} height={big ? 46 : 32} rx={2} fill={`var(${m <= value ? '--accent' : '--line'})`} />;
        })}
        <rect x={x(value) - 8} y={2.5} width={20} height={57} rx={10} fill="var(--surface)" stroke="var(--accent)" strokeWidth={5} />
        {onChange && [30, 60, 90, 120, 150, 180].map((m) => (
          <text key={m} x={m === MAX ? 354 : x(m) + 2} y={78} textAnchor={m === MAX ? 'end' : 'middle'}>
            {m === 30 ? tr('30 мин') : m % 60 ? dec(m / 60) : tr('{0} ч', m / 60)}
          </text>
        ))}
      </svg>
      {onChange && (
        <input type="range" min={15} max={MAX} step={5} value={value} aria-label={tr('Свободное время')} aria-valuetext={span(value)} onChange={(e) => onChange(Number(e.target.value))} />
      )}
    </span>
  );
}

// Сколько времени выбрано: помним между открытиями
const KEY = 'kk.time';
export const freeTime = {
  get: () => {
    const v = Number(localStorage.getItem(KEY));
    return v >= 15 && v <= MAX ? v : 120;
  },
  set: (v: number) => localStorage.setItem(KEY, String(v)),
};
