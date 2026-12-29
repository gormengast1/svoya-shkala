import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { country, films } from '../format.ts';
import { tr } from '../i18n.ts';
import { haptic } from '../tg.ts';
import { useParam } from '../place.ts';
import { Chips } from './Bits.tsx';

type Data = typeof import('../map-data.ts');
export interface Seen { code: string; n: number }

// Границы весят 40 КБ, поэтому грузим их, только когда карту показывают
let data: Data | null = null;
function useMap(): Data | null | 'failed' {
  const [d, set] = useState<Data | null | 'failed'>(data);
  useEffect(() => {
    if (!data) void import('../map-data.ts').then((m) => set((data = m)), () => set('failed'));
  }, []);
  return d;
}

type Area = 'world' | 'europe' | 'asia';
const BOX: Record<Area, readonly [number, number, number, number]> = { world: [0, 0, 1000, 464], europe: [425, 32, 170, 120], asia: [570, 70, 340, 235] };

// Карта с закрашенными странами. Рядом всегда есть список: диктору и клавиатуре карта не нужна.
// onOpen — открыть фильмы страны; без него карта просто картинка.
export function WorldMap({ items, onOpen }: { items: Seen[]; onOpen?: (code: string) => void }) {
  const map = useMap();
  const svg = useRef<SVGSVGElement>(null);
  const [area, setArea] = useParam<Area>('map', 'world', ['world', 'europe', 'asia']);
  const [on, setOn] = useState<string | null>(null);
  const seen = new Map(items.map((x) => [x.code, x.n]));
  if (map === 'failed') return <p className="note">{tr('Карта не загрузилась, страны есть в списке')}</p>;
  const box = BOX[onOpen ? area : 'world'];

  // Мелкую страну пальцем не попасть: берём ближайшую закрашенную в пределах 24 px
  function tap(e: MouseEvent) {
    const at = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y);
      const code = el && svg.current!.contains(el) ? el.getAttribute('data-c') : null;
      return code && seen.has(code) ? code : null;
    };
    let hit = at(e.clientX, e.clientY);
    for (let r = 4; !hit && r <= 24; r += 4) {
      for (let i = 0; !hit && i < 16; i++) hit = at(e.clientX + r * Math.cos((i * Math.PI) / 8), e.clientY + r * Math.sin((i * Math.PI) / 8));
    }
    if (hit) haptic.select();
    setOn(hit);
  }

  return (
    <div className="map">
      {onOpen && <Chips label={tr('Часть карты')} value={area} options={[['world', tr('Весь мир')], ['europe', tr('Европа')], ['asia', tr('Азия')]]} onChange={(a) => (setArea(a), setOn(null))} />}
      <svg ref={svg} viewBox={box.join(' ')} aria-hidden="true" onClick={onOpen && tap}>
        {map && Object.entries(map.LAND).map(([c, d]) => <path key={c} data-c={c} d={d} className={c === on ? 'on' : seen.has(c) ? 'seen' : undefined} />)}
        {map && Object.entries(map.DOTS).map(([c, [x, y]]) => seen.has(c) && <circle key={c} data-c={c} cx={x} cy={y} r={box[2] / 110} className={c === on ? 'on' : 'seen'} />)}
      </svg>
      {onOpen && (
        <div className="row map-on" aria-live="polite">
          {on ? <><span className="grow col"><b className="t16">{country(on)}</b><span className="note">{films(seen.get(on)!)}</span></span><button className="lk" onClick={() => onOpen(on)}>{tr('Открыть')}</button></> : <span className="note">{tr('Нажми на закрашенную страну')}</span>}
        </div>
      )}
      {map && onOpen && <Gone codes={items.map((x) => x.code).filter((c) => !map.LAND[c] && !map.DOTS[c])} />}
    </div>
  );
}

const Gone = ({ codes }: { codes: string[] }) => (codes.length ? <p className="note">{tr('На современной карте нет: {0}', codes.map(country).join(', '))}</p> : null);
