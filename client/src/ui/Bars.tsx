import { num, rating as fmt } from '../format.ts';

// Свои оценки от 0,5 до 5. С onPick столбик открывает фильмы с этой оценкой.
export function Bars({ counts, on, onPick, height = 72 }: { counts: number[]; on?: number | null; onPick?: (r: number) => void; height?: number }) {
  const max = Math.max(1, ...counts);
  return (
    <div className="bars" role="group" aria-label="Твои оценки">
      {counts.map((n, i) => {
        const r = (i + 1) / 2;
        const body = (
          <>
            {(on === r || on == null) && n > 0 && <em aria-hidden="true">{n > 999 ? `${Math.round(n / 100) / 10}к`.replace('.', ',') : n}</em>}
            <i style={{ height: Math.round((n / max) * height) }} />
            <span aria-hidden="true">{fmt(r)}</span>
          </>
        );
        const label = `Оценка ${fmt(r)}: ${num(n)}`;
        const mark = on === r ? '' : undefined;
        return onPick ? (
          <button key={r} type="button" data-on={mark} aria-label={label} onClick={() => onPick(r)} disabled={n === 0}>{body}</button>
        ) : (
          <span key={r} data-on={mark} role="img" aria-label={label}>{body}</span>
        );
      })}
    </div>
  );
}
