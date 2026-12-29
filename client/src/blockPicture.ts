import { country } from './format.ts';
import { tr } from './i18n.ts';
import { cut, END, finish, FONTS, lines, load, sheet, SIDE, star, W, WIDE } from './pictures.ts';
import { posterUrl } from './ui/Poster.tsx';

// Картинка одного блока итогов: заголовок и строки (с постерами или полоской), либо постеры сеткой, либо карта.
interface Art { title: string; poster: string | null }
export interface BlockRow {
  head?: boolean; // подзаголовок внутри блока
  name: string;
  note?: string;
  value?: string;
  lead?: Art; // постер слева
  side?: Art[]; // постеры справа стопкой
  bar?: readonly [number, number | null]; // доля и метка «было», в процентах
}
export interface Block { year: number; title: string; note?: string; rows?: BlockRow[]; tiles?: (Art & { rating: number | null })[]; countries?: string[] }

const INK = '#eeeeee';
const DIM = '#b2b2b2';
const TRACK = '#3a3a3a';
const HEAD = 84;

export async function blockPicture(b: Block): Promise<Blob> {
  const { c, g } = sheet();
  const rows = b.rows ?? [];
  const art = [...(b.tiles ?? []), ...rows.flatMap((r) => [...(r.lead ? [r.lead] : []), ...(r.side ?? [])])];
  const got = new Map<Art, HTMLImageElement | null>();
  const [map] = await Promise.all([
    b.countries ? import('./map-data.ts') : null,
    FONTS([b.title, b.note, ...rows.flatMap((r) => [r.name, r.note, r.value]), ...art.map((a) => a.title)].join('')),
    ...art.map(async (a) => got.set(a, await load(posterUrl(a.poster, b.tiles ? 'w342' : 'w185') ?? ''))),
  ]);
  const text = (font: string, color: string) => ((g.font = font), (g.fillStyle = color));

  // Постер. Не загрузился или его нет: название на сером
  const paint = (a: Art, x: number, y: number, w: number, h: number) => {
    const img = got.get(a);
    g.save();
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, 8);
    else g.rect(x, y, w, h);
    g.clip();
    if (img) {
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      g.drawImage(img, (img.naturalWidth - w / k) / 2, (img.naturalHeight - h / k) / 2, w / k, h / k, x, y, w, h);
    } else {
      g.fillStyle = TRACK;
      g.fillRect(x, y, w, h);
      if (w > 160) {
        text('400 28px Inter, sans-serif', INK);
        cut(g, lines(g, a.title, w - 32), 5, w - 32).forEach((l, i) => g.fillText(l, x + 16, y + 48 + i * 36));
      }
    }
    g.restore();
  };

  let y = 270;
  text('400 40px Inter, sans-serif', DIM);
  g.fillText(tr('Итоги {0}', b.year), SIDE, y);
  text('500 80px Lora, serif', INK);
  y += 20;
  for (const l of cut(g, lines(g, b.title, WIDE), 3, WIDE)) g.fillText(l, SIDE, (y += 92) - 8);
  if (b.note) {
    text('400 36px Inter, sans-serif', DIM);
    for (const l of cut(g, lines(g, b.note, WIDE), 2, WIDE)) g.fillText(l, SIDE, (y += 50) + 14);
    y += 14;
  }
  y += 60;

  if (map) {
    const seen = new Set(b.countries);
    const k = (W - 80) / map.SIZE[0];
    g.save();
    g.translate(40, y);
    g.scale(k, k);
    g.lineWidth = 0.6;
    g.strokeStyle = '#121212';
    for (const [code, d] of Object.entries(map.LAND)) {
      const p = new Path2D(d);
      g.fillStyle = seen.has(code) ? INK : TRACK;
      g.fill(p);
      g.stroke(p);
    }
    g.fillStyle = INK;
    for (const [code, [x, cy]] of Object.entries(map.DOTS)) {
      if (!seen.has(code)) continue;
      g.beginPath();
      g.arc(x, cy, 5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    y += map.SIZE[1] * k + 60;
    const gone = b.countries!.filter((x) => !map.LAND[x] && !map.DOTS[x]);
    if (gone.length) {
      text('400 32px Inter, sans-serif', DIM);
      for (const l of cut(g, lines(g, tr('На современной карте нет: {0}', gone.map(country).join(', ')), WIDE), 2, WIDE)) g.fillText(l, SIDE, (y += 44) - 44);
      y += 20;
    }
  }

  if (b.tiles) {
    const n = Math.min(6, b.tiles.length);
    const cols = n < 3 ? n : n === 4 ? 2 : 3;
    const deep = Math.ceil(n / cols);
    const gap = 24;
    const w = Math.min((WIDE - gap * (cols - 1)) / cols, ((END - y) / deep - 72) / 1.5);
    b.tiles.slice(0, n).forEach((t, i) => {
      const x = SIDE + (i % cols) * (w + gap);
      const top = y + Math.floor(i / cols) * (w * 1.5 + 72);
      paint(t, x, top, w, w * 1.5);
      for (let s = 0; t.rating != null && s < Math.ceil(t.rating); s++) star(g, x + s * 36, top + w * 1.5 + 14, 15, Math.min(1, t.rating - s));
    });
  }

  // Строки делят место поровну; лишние не рисуем, чтобы остальные читались
  const heads = rows.filter((r) => r.head).length;
  const tall = rows.some((r) => r.lead ?? r.side);
  // До трёх строк с постерами: имя сверху, постеры под ним во всю ширину
  const strip = rows.length <= 3 && rows.every((r) => r.side?.length);
  const least = strip ? 300 : tall ? 150 : 92;
  const room = Math.max(1, Math.floor((END - y - heads * HEAD) / least));
  let left = room;
  const shown = rows.filter((r) => r.head || left-- > 0);
  const step = Math.min(strip ? 420 : tall ? (rows.length <= 3 ? 340 : 260) : 190, (END - y - heads * HEAD) / Math.max(1, shown.length - heads));
  for (const r of shown) {
    if (r.head) {
      text('500 36px Inter, sans-serif', DIM);
      g.fillText(r.name, SIDE, y + 44, WIDE);
      y += HEAD;
      continue;
    }
    if (strip) {
      text('400 34px Inter, sans-serif', DIM);
      const v = g.measureText(r.note ?? '').width;
      g.fillText(r.note ?? '', W - SIDE - v, y + 40);
      text('500 42px Inter, sans-serif', INK);
      g.fillText(cut(g, lines(g, r.name, WIDE - v - 32), 1, WIDE - v - 32)[0] ?? '', SIDE, y + 40);
      const w = Math.min((WIDE - 48) / 4, (step - 112) / 1.5);
      r.side!.slice(0, 4).forEach((a, i) => paint(a, SIDE + i * (w + 16), y + 64, w, w * 1.5));
      y += step;
      continue;
    }
    const h = step - 28;
    const w = h / 1.5;
    let x = SIDE;
    let wide = WIDE;
    if (r.lead) {
      paint(r.lead, x, y, w, h);
      x += w + 32;
      wide -= w + 32;
    }
    if (r.side?.length) {
      const side = r.side.slice(0, 4);
      const shift = w * 0.6;
      const all = w + shift * (side.length - 1);
      side.forEach((a, i) => paint(a, W - SIDE - all + i * shift, y, w, h));
      wide -= all + 32;
    }
    if (r.value) {
      text('500 52px Lora, serif', INK);
      const v = g.measureText(r.value).width;
      g.fillText(r.value, W - SIDE - v, y + (r.bar ? 44 : h / 2 + 18));
      wide -= v + 32;
    }
    text('500 42px Inter, sans-serif', INK);
    const name = cut(g, lines(g, r.name, wide), tall && h >= 150 ? 2 : 1, wide);
    const block = name.length * 52 + (r.note ? 46 : 0);
    let ty = r.bar ? y : y + (h - block) / 2;
    for (const l of name) g.fillText(l, x, (ty += 52) - 12);
    if (r.note) {
      text('400 34px Inter, sans-serif', DIM);
      g.fillText(cut(g, lines(g, r.note, wide), 1, wide)[0] ?? '', x, ty + 34);
    }
    if (r.bar) {
      const by = y + 66;
      g.fillStyle = TRACK;
      g.fillRect(SIDE, by, WIDE, 16);
      g.fillStyle = INK;
      g.fillRect(SIDE, by, (WIDE * r.bar[0]) / 100, 16);
      if (r.bar[1] != null) {
        g.fillStyle = '#121212';
        g.fillRect(SIDE + (WIDE * r.bar[1]) / 100 - 6, by - 10, 12, 36);
        g.fillStyle = DIM;
        g.fillRect(SIDE + (WIDE * r.bar[1]) / 100 - 2, by - 10, 4, 36);
      }
    }
    y += step;
  }
  return finish(c, SIDE);
}
