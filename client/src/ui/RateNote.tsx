import { percentile, percentileLabel, scaleState, stepIndex } from '@domain/scale.ts';
import type { WorkLite } from '../api/index.ts';

// Под дисками: место среди своих оценок и пара фильмов с такой же.
export function RateNote({ value, counts, peers }: { value: number | null; counts: number[]; peers: WorkLite[][] | null }) {
  if (value == null) return <p className="note">Нажми на диск или проведи пальцем</p>;
  const same = peers?.[stepIndex(value)]?.slice(0, 2) ?? [];
  const place = scaleState(counts).ready ? percentileLabel(percentile(counts, value)) : null;
  return (
    <p className="note" aria-live="polite">
      {place && place[0]!.toUpperCase() + place.slice(1)}
      {place && same.length > 0 && <br />}
      {same.length > 0 && <>Наравне с {same.map((x) => `«${x.title}»`).join(' и ')}</>}
    </p>
  );
}
