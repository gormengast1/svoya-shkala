import { useState } from 'react';

export const posterUrl = (path: string | null | undefined, w: 'w185' | 'w342' | 'w780' = 'w185') =>
  path ? (/^(https?|data):/.test(path) ? path : `https://image.tmdb.org/t/p/${w}${path}`) : null;

// Постер во всю ширину родителя. Нет картинки или не загрузилась: видно название.
export function Poster({ title, path, big = false, w }: { title: string; path: string | null; big?: boolean; w?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = posterUrl(path, big ? 'w342' : 'w185');
  return (
    <span className="poster" style={w ? { width: w } : undefined}>
      {url && broken !== url ? (
        <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(url)} />
      ) : (w ?? 100) >= 88 ? (
        <span className="no" lang="ru" aria-hidden="true">{title}</span>
      ) : null}
    </span>
  );
}
