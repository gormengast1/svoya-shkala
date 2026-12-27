import { useState, type CSSProperties } from 'react';
import { titleLang } from '../i18n.ts';

export const posterUrl = (path: string | null | undefined, w: 'w92' | 'w154' | 'w185' | 'w342' | 'w780' = 'w185') => {
  if (!path) return null;
  if (!/^(https?:|data:|\/v1\/)/.test(path)) return `https://image.tmdb.org/t/p/${w}${path}`;
  // у Open Library размер в имени файла, у Google отдельным параметром
  if (path.includes('covers.openlibrary.org')) return w !== 'w342' && w !== 'w780' ? path.replace('-L.jpg', '-M.jpg') : path;
  if (path.includes('books.google') && (w === 'w342' || w === 'w780')) return `${path}&fife=w480`;
  return path;
};

// Автор нужен обложке, только если это книга
export const authorOf = (w: { kind?: string; directors?: string[] | null }) => (w.kind === 'book' ? (w.directors?.join(', ') ?? '') : undefined);

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Книга без обложки: название и автор на чёрном, белом или сером. Тон от названия, чтобы не менялся.
function Drawn({ title, author, small }: { title: string; author: string; small: boolean }) {
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
  return (
    <span className="drawn" data-tone={hash(title) % 4} data-small={small || undefined} style={{ '--n': longest } as CSSProperties} aria-hidden="true">
      {small ? <b>{title.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase()}</b> : <><b>{title}</b><i>{author}</i></>}
    </span>
  );
}

// Постер во всю ширину родителя. Нет картинки или не загрузилась: видно название.
export function Poster({ title, path, author, big = false, w }: { title: string; path: string | null; author?: string; big?: boolean; w?: number }) {
  const [broken, setBroken] = useState<string[]>([]);
  // крупная не нашлась: пробуем ту, что прислал источник
  const url = [posterUrl(path, big ? 'w342' : 'w185'), author == null ? null : path].find((u) => u && !broken.includes(u));
  const fail = () => url && setBroken((b) => [...b, url]);
  return (
    <span className="poster" style={w ? { width: w } : undefined}>
      {url ? (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy={author == null ? undefined : 'no-referrer'}
          onError={fail}
          onLoad={(e) => e.currentTarget.naturalWidth < 20 && fail()} // вместо обложки прислали пустую точку
        />
      ) : author != null ? (
        <Drawn title={title} author={author} small={(w ?? 100) < 88} />
      ) : (w ?? 100) >= 88 ? (
        <span className="no" lang={titleLang} aria-hidden="true">{title}</span>
      ) : null}
    </span>
  );
}
