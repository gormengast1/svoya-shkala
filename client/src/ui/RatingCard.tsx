import { stepIndex, total } from '@domain/scale.ts';
import type { WorkLite } from '../api/index.ts';
import { num, plural, rating as fmt } from '../format.ts';
import { Icon } from './Icon.tsx';
import { RateInput } from './Marks.tsx';
import { RateNote } from './RateNote.tsx';

// Оценка на карточке: звёзды, «Нравится» и место этой оценки среди своих.
export function RatingCard({ value, onChange, counts, peers, liked, onLike, empty = 'Твоя оценка' }: {
  value: number | null;
  onChange: (v: number | null) => void;
  counts: number[];
  peers: WorkLite[][] | null;
  liked: boolean;
  onLike: () => void;
  empty?: string; // подпись, пока оценки нет
}) {
  const n = counts[value == null ? -1 : stepIndex(value)] ?? 0;
  const max = Math.max(1, ...counts);
  return (
    <section className="card" aria-label="Твоя оценка">
      <div className="row" style={{ margin: '-12px 0' }}>
        <span className="note grow">{value == null ? empty : 'Твоя оценка'}</span>
        <button className="ib edge" style={{ margin: '0 -12px 0 0' }} aria-label="Нравится" aria-pressed={liked} onClick={onLike}><Icon name="like" fill={liked} /></button>
      </div>
      <div className="rate">
        <RateInput value={value} onChange={onChange} />
        <b>{value == null ? '' : fmt(value)}</b>
      </div>
      <RateNote value={value} counts={counts} peers={peers} />
      {counts.some(Boolean) && (
        <>
          <div className="mini" aria-hidden="true">
            {counts.map((x, i) => <i key={i} data-on={value != null && i === stepIndex(value) ? '' : undefined} style={{ height: Math.round((x / max) * 40) }} />)}
          </div>
          <span className="note">
            {value == null
              ? `Всего твоих оценок: ${num(total(counts))}`
              : `Такую оценку ты ставил ${num(n)} ${plural(n, 'раз', 'раза', 'раз')} из ${num(total(counts))}`}
          </span>
        </>
      )}
    </section>
  );
}
