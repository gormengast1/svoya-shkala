import type { Recap } from './api/index.ts';
import { films, monthShort, num, plural, today } from './format.ts';
import { tr } from './i18n.ts';
import { posterUrl } from './ui/Poster.tsx';

const dayMap = (log: Recap['log']) => {
  const m = new Map<string, Recap['log']>();
  for (const e of log) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return m;
};

// Картинка года для истории, 1080×1920: строка — месяц, полоска — постер в день просмотра. Сверху и снизу место, где Telegram
// и Instagram кладут свои кнопки. Фон всегда тёмный: на нём постеры ярче.
const W = 1080;
const H = 1920;
const X = 156;
const FIELD = 832;
const TOP = 520;
const ROW = 84;
const STEP = 92;

// Не загрузился постер: полоска останется серой, картинка всё равно получится
const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => done(null), 12_000);
    img.onload = () => (clearTimeout(t), done(img));
    img.onerror = () => (clearTimeout(t), done(null));
    // адрес отличается от того, что на экране: иначе браузер отдаст копию без разрешения рисовать её на холсте
    img.src = src.startsWith('data:') ? src : `${src}${src.includes('?') ? '&' : '?'}canvas`;
  });

export async function yearPicture(r: Recap): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const count = films(r.films);
  const time = r.hours > 0 ? `${num(r.hours)} ${plural(r.hours, 'час', 'часа', 'часов')}` : '';
  await Promise.all([document.fonts.load('500 200px Lora', `${r.year}`), document.fonts.load('400 40px Inter', count + time), document.fonts.load('500 40px Lora', tr('Кинокубрик'))]).catch(() => {});

  g.fillStyle = '#121212';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#eeeeee';
  g.font = '500 200px Lora, serif';
  g.fillText(String(r.year), X - 8, 376);
  g.font = '400 44px Inter, sans-serif';
  g.fillStyle = '#b2b2b2';
  g.fillText([count, time].filter(Boolean).join(', '), X, 456);

  const posters = new Map<string, HTMLImageElement | null>();
  const paths = [...new Set(r.log.map((e) => r.works[e.id]!.poster))].flatMap((p) => posterUrl(p, 'w154') ?? []);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < paths.length) {
      const p = paths[next++]!;
      posters.set(p, await load(p));
    }
  }));

  const cell = FIELD / 31;
  const now = today();
  g.font = '400 26px Inter, sans-serif';
  for (let m = 0; m < 12; m++) {
    const month = `${r.year}-${String(m + 1).padStart(2, '0')}`;
    const lived = month < now.slice(0, 7) ? new Date(r.year, m + 1, 0).getDate() : month === now.slice(0, 7) ? Number(now.slice(8)) : 0;
    g.fillStyle = '#212121';
    g.fillRect(X, TOP + m * STEP, cell * lived, ROW);
    g.fillStyle = '#8c8c8c';
    g.textAlign = 'right';
    g.fillText(monthShort(m), X - 20, TOP + m * STEP + ROW / 2 + 9);
    g.textAlign = 'left';
  }
  for (const [date, list] of dayMap(r.log)) {
    const x = X + (Number(date.slice(8)) - 1) * cell;
    const y = TOP + (Number(date.slice(5, 7)) - 1) * STEP;
    const h = ROW / list.length;
    list.forEach((e, i) => {
      const img = posters.get(posterUrl(r.works[e.id]!.poster, 'w154') ?? '');
      const [w, tall] = [cell - 2, h - (i < list.length - 1 ? 2 : 0)];
      if (!img) {
        g.fillStyle = '#6f6f6f';
        return g.fillRect(x, y + i * h, w, tall);
      }
      const k = Math.max(w / img.naturalWidth, tall / img.naturalHeight);
      g.drawImage(img, (img.naturalWidth - w / k) / 2, (img.naturalHeight - tall / k) / 2, w / k, tall / k, x, y + i * h, w, tall);
    });
  }
  g.fillStyle = '#eeeeee';
  g.font = '500 44px Lora, serif';
  g.fillText(tr('Кинокубрик'), X, 1710);

  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  if (!blob) throw new Error(tr('Картинка не получилась. Попробуй ещё раз'));
  return blob;
}
