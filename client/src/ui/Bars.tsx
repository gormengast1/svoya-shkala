import { num, rating as fmt } from '../format.ts';
import { tr } from '../i18n.ts';

// Оценки от 0,5 до 5. Свой столбик открывает фильмы с этой оценкой.
export function Bars({ counts, onPick, say = tr('Твои оценки') }: { counts: number[]; onPick?: (r: number) => void; say?: string }) {
  const max = Math.max(1, ...counts);
  return (
    <div className="bars" role="group" aria-label={say} style={{ height: 120 }}>
      {counts.map((n, i) => {
        const r = (i + 1) / 2;
        if (!onPick) {
          return (
            <span key={r} data-on={n === max ? '' : undefined} role="img" aria-label={tr('Оценка {0}: {1}', fmt(r), num(n))}>
              <i style={{ height: Math.round((n / max) * 88) }} />
              <span aria-hidden="true">{fmt(r)}</span>
            </span>
          );
        }
        return (
          <button key={r} type="button" data-on={n === max ? '' : undefined} aria-label={tr('Оценка {0}: {1}', fmt(r), num(n))} onClick={() => onPick(r)} disabled={n === 0}>
            <i style={{ height: Math.round((n / max) * 88) }} />
            <span aria-hidden="true">{fmt(r)}</span>
          </button>
        );
      })}
    </div>
  );
}

// Столбики с числом сверху: месяцы, дни недели
export function Columns({ values, labels, say, height }: { values: number[]; labels: string[]; say: (i: number) => string; height: number }) {
  const max = Math.max(1, ...values);
  return (
    <div className="bars" style={{ height: height + 44 }}>
      {values.map((n, i) => (
        <span key={i} data-on={n === max ? '' : undefined} role="img" aria-label={`${say(i)}: ${n}`}>
          <span aria-hidden="true">{n || ''}</span>
          {n > 0 && <i style={{ height: Math.round((n / max) * height) }} />}
          <span aria-hidden="true">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}
