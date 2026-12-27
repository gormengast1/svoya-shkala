import { percentile, percentileLabel, scaleState, stepIndex } from '@domain/scale.ts';
import type { WorkLite } from '../api/index.ts';
import { tr, trReady } from '../i18n.ts';

// Под звёздами: пара фильмов с такой же оценкой, а если их нет, место среди своих оценок.
export function RateNote({ value, counts, peers }: { value: number | null; counts: number[]; peers: WorkLite[][] | null }) {
  if (value == null) return <p className="note rate-note">{tr('Нажми на звезду или проведи пальцем')}</p>;
  const same = peers?.[stepIndex(value)]?.slice(0, 2) ?? [];
  const place = scaleState(counts).ready ? trReady(percentileLabel(percentile(counts, value))) : null;
  return (
    <p className="note rate-note" aria-live="polite">
      {same.length > 0 ? tr('Наравне с {0}', same.map((x) => tr('«{0}»', x.title)).join(tr(' и '))) : place && place[0]!.toUpperCase() + place.slice(1)}
    </p>
  );
}
