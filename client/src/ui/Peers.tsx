import type { ReactNode } from 'react';
import type { WorkLite } from '../api/index.ts';
import { Pic } from './Pic.tsx';

export function Peers<T extends WorkLite>({ items, sub, onOpen, w, animateKey }: {
  items: T[];
  sub: (x: T) => ReactNode;
  onOpen?: (x: T) => void;
  w?: number;
  animateKey?: string | number;
}) {
  return (
    <div className={`peers${animateKey != null ? ' in' : ''}`} key={animateKey}>
      {items.map((x) => (
        <button key={x.id} type="button" onClick={() => onOpen?.(x)} disabled={!onOpen} style={w ? { width: w } : undefined}>
          <Pic title={x.title} path={x.poster} w={w ?? 108} />
          <b>{x.title}</b>
          <small>{sub(x)}</small>
        </button>
      ))}
    </div>
  );
}
