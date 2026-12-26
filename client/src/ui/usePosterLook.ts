import { useEffect, useState, type CSSProperties } from 'react';
import { useDark } from '../theme.ts';
import { averageHex, backdropOf, NEUTRAL, screenHex, toneOf, type PosterTone } from './posterColor.ts';
import { posterUrl } from './Poster.tsx';

interface Look {
  tone: PosterTone;
  art: Record<'light' | 'dark', { url: string; top: string }> | null;
}
const EMPTY: Look = { tone: NEUTRAL, art: null };
const cache = new Map<string, Look>();
const W = 40;
const H = 60;

async function read(url: string): Promise<Look> {
  const img = new Image();
  img.crossOrigin = 'anonymous'; // без этого браузер не отдаст пиксели чужого сервера
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const side = (scheme: 'light' | 'dark') => {
    const b = backdropOf(px, scheme);
    ctx.putImageData(new ImageData(b, W, H), 0, 0);
    return { url: canvas.toDataURL(), top: averageHex(b, 0, W * 4 * 8) };
  };
  return { tone: toneOf(px), art: { light: side('light'), dark: side('dark') } };
}

// Вид экрана от постера. Нет постера или картинка не отдаёт пиксели — спокойный нейтральный.
export function usePosterLook(path: string | null | undefined) {
  const url = posterUrl(path ?? null, 'w185');
  const [look, setLook] = useState<Look>(() => (url && cache.get(url)) || EMPTY);
  const dark = useDark();
  useEffect(() => {
    let alive = true;
    const known = url ? cache.get(url) : EMPTY;
    if (known) setLook(known);
    else
      read(url!).then(
        (l) => {
          cache.set(url!, l);
          if (alive) setLook(l);
        },
        () => alive && setLook(EMPTY),
      );
    return () => {
      alive = false;
    };
  }, [url]);

  const scheme = dark ? 'dark' : 'light';
  const { tone, art } = look;
  const bottom = screenHex(tone, scheme);
  return {
    style: { '--h': tone.hue, '--c': tone.chroma, '--bh': tone.baseHue, '--bc': tone.baseChroma } as CSSProperties,
    art: art?.[scheme].url ?? null,
    top: art?.[scheme].top ?? bottom,
    bottom,
  };
}
