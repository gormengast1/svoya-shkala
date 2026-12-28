import { stepIndex, total } from '@domain/scale.ts';
import type { WorkLite } from '../api/index.ts';
import { num, plural, rating as fmt } from '../format.ts';
import { Icon } from './Icon.tsx';
import { RateInput } from './Marks.tsx';
import { RateNote } from './RateNote.tsx';
import { tr } from '../i18n.ts';

// Оценка на карточке: звёзды, «Нравится», место этой оценки среди своих и средняя у всех.
// Столбики всех своих оценок живут только в профиле: на карточке их принимали за оценки фильма.
export function RatingCard({ value, onChange, counts, peers, liked, onLike, empty = tr('Твоя оценка'), others }: {
  value: number | null;
  onChange: (v: number | null) => void;
  counts: number[];
  peers: WorkLite[][] | null;
  liked: boolean;
  onLike: () => void;
  empty?: string; // подпись, пока оценки нет
  others?: string; // что думают остальные
}) {
  const n = counts[value == null ? -1 : stepIndex(value)] ?? 0;
  return (
    <section className="card" aria-label={tr('Твоя оценка')}>
      <div className="row" style={{ margin: '-12px 0' }}>
        <span className="note grow">{value == null ? empty : tr('Твоя оценка')}</span>
        <button className="ib edge" style={{ margin: '0 -12px 0 0' }} aria-label={tr('Нравится')} aria-pressed={liked} onClick={onLike}><Icon name="like" fill={liked} /></button>
      </div>
      <div className="rate">
        <RateInput value={value} onChange={onChange} />
        <b>{value == null ? '' : fmt(value)}</b>
      </div>
      <RateNote value={value} counts={counts} peers={peers} />
      {value != null && n > 0 && <span className="note">{tr('Такую оценку ты ставил {0} {1} из {2}', num(n), plural(n, 'раз', 'раза', 'раз'), num(total(counts)))}</span>}
      {others && <span className="note">{others}</span>}
    </section>
  );
}
