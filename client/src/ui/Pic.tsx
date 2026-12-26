import { useState } from 'react';
import { posterUrl } from './Poster.tsx';

// Постер без рисованной заглушки: нет картинки или она не загрузилась — видно название.
export function Pic({ title, path, w, className = '' }: { title: string; path: string | null; w?: number; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = posterUrl(path, (w ?? 164) > 90 ? 'w342' : 'w185');
  return (
    <span className={`pic ${className}`} style={w ? { width: w } : undefined}>
      {url && broken !== url ? <img src={url} alt="" decoding="async" draggable={false} onError={() => setBroken(url)} /> : (w ?? 164) >= 72 && <span>{title}</span>}
    </span>
  );
}
