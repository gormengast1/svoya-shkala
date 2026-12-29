import type { Recap } from './api/index.ts';
import { plain } from './ui/ReviewText.tsx';
import { books, films, monthShort, num, plural, today } from './format.ts';
import { tr } from './i18n.ts';
import { posterUrl } from './ui/Poster.tsx';
import { blockPicture, type Block } from './blockPicture.ts';

const dayMap = (log: Recap['log']) => {
  const m = new Map<string, Recap['log']>();
  for (const e of log) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return m;
};

// Что рисуем. Все картинки 1080×1920 и на тёмном: сверху и снизу место, где Telegram и Instagram кладут свои кнопки.
export type Pic =
  | { kind: 'year'; recap: Recap }
  | ({ kind: 'block' } & Block)
  | { kind: 'review'; title: string; by: string[]; year: number | null; poster: string | null; rating: number | null; body: string; spoiler: boolean }
  | { kind: 'quiz'; date: string; score: string; hits: boolean[] };

export const draw = (p: Pic) => (p.kind === 'year' ? yearPicture(p.recap) : p.kind === 'block' ? blockPicture(p) : p.kind === 'review' ? reviewPicture(p) : quizPicture(p));

// Картинка года: строка — месяц, полоска — постер в день просмотра. Фон всегда тёмный: на нём
// постеры ярче.
export const W = 1080;
export const H = 1920;
const X = 156;
const FIELD = 832;
const TOP = 520;
const ROW = 84;
const STEP = 92;

// Не загрузился постер: полоска останется серой, картинка всё равно получится
export const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    if (!src) return done(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => done(null), 12_000);
    img.onload = () => (clearTimeout(t), done(img));
    img.onerror = () => (clearTimeout(t), done(null));
    // адрес отличается от того, что на экране: иначе браузер отдаст копию без разрешения рисовать её на холсте
    img.src = src.startsWith('data:') ? src : `${src}${src.includes('?') ? '&' : '?'}canvas`;
  });

export const FONTS = (text: string) => Promise.all([document.fonts.load('500 200px Lora', text), document.fonts.load('400 40px Inter', text), document.fonts.load('500 40px Lora', tr('Кинокубрик'))]).catch(() => {});

export function sheet() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121212';
  g.fillRect(0, 0, W, H);
  return { c, g };
}

export async function finish(c: HTMLCanvasElement, x: number): Promise<Blob> {
  const g = c.getContext('2d')!;
  g.fillStyle = '#eeeeee';
  g.font = '500 44px Lora, serif';
  g.fillText(tr('Кинокубрик'), x, 1710);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  if (!blob) throw new Error(tr('Картинка не получилась. Попробуй ещё раз'));
  return blob;
}

// Строки текста по ширине. Слово длиннее строки режем по буквам
export function lines(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const part of text.split('\n')) {
    let row = '';
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = row ? `${row} ${word}` : word;
      if (g.measureText(next).width <= width) {
        row = next;
        continue;
      }
      if (row) out.push(row);
      row = '';
      for (const ch of word) {
        if (g.measureText(row + ch).width > width) out.push(row), (row = '');
        row += ch;
      }
    }
    if (row || out.length) out.push(row);
  }
  while (out.at(-1) === '') out.pop();
  return out;
}

// Не влезло: последняя строка кончается многоточием
export function cut(g: CanvasRenderingContext2D, all: string[], max: number, width: number): string[] {
  if (all.length <= max) return all;
  const kept = all.slice(0, max);
  while (kept.length > 1 && !kept.at(-1)) kept.pop();
  let last = kept.pop()!;
  while (last && g.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  return [...kept, `${last.replace(/[\s.,:;–—-]+$/, '')}…`];
}

export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, part: number) {
  g.save();
  const p = new Path2D();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    p.lineTo(x + r + d * Math.cos(a), y + r + d * Math.sin(a));
  }
  p.closePath();
  g.clip(p);
  g.fillStyle = '#eeeeee';
  g.fillRect(x, y, r * 2 * part, r * 2);
  g.restore();
}

export const SIDE = 120;
export const WIDE = W - SIDE * 2;
export const END = 1610; // ниже имя приложения

async function reviewPicture(p: Extract<Pic, { kind: 'review' }>): Promise<Blob> {
  const { c, g } = sheet();
  const body = plain(p.body);
  const [img] = await Promise.all([load(posterUrl(p.poster, 'w342') ?? ''), FONTS(`${p.title}${body}${p.by.join()}`)]);
  let y = 250;
  const [pw, ph] = body.length < 160 ? [440, 660] : [300, 450]; // короткой рецензии крупный постер
  if (img) {
    const k = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
    g.save();
    g.beginPath();
    g.roundRect?.(SIDE, y, pw, ph, 12);
    if (!g.roundRect) g.rect(SIDE, y, pw, ph);
    g.clip();
    g.drawImage(img, (img.naturalWidth - pw / k) / 2, (img.naturalHeight - ph / k) / 2, pw / k, ph / k, SIDE, y, pw, ph);
    g.restore();
    y += ph + 40;
  }
  g.fillStyle = '#eeeeee';
  g.font = '500 72px Lora, serif';
  for (const row of cut(g, lines(g, p.title, WIDE), 3, WIDE)) g.fillText(row, SIDE, (y += 84) - 20);
  g.font = '400 36px Inter, sans-serif';
  g.fillStyle = '#b2b2b2';
  const about = cut(g, lines(g, [p.by.slice(0, 2).join(', '), p.year].filter(Boolean).join(', '), WIDE), 1, WIDE)[0];
  if (about) g.fillText(about, SIDE, (y += 52) - 8);
  if (p.rating != null) {
    for (let i = 0; i < Math.ceil(p.rating); i++) star(g, SIDE + i * 60, y + 24, 24, Math.min(1, p.rating - i));
    y += 80;
  }
  y += 56;
  // Короткую рецензию пишем крупно, длинную мельче, а совсем длинную обрываем
  let size = 60;
  let rows: string[];
  for (;;) {
    g.font = `400 ${size}px Lora, serif`;
    rows = lines(g, body, WIDE);
    if (size <= 40 || y + rows.length * size * 1.45 <= END) break;
    size -= 4;
  }
  g.fillStyle = '#eeeeee';
  const step = Math.round(size * 1.45);
  for (const row of cut(g, rows, Math.max(1, Math.floor((END - y) / step)), WIDE)) g.fillText(row, SIDE, (y += step) - Math.round(size * 0.4));
  return finish(c, SIDE);
}

async function quizPicture(p: Extract<Pic, { kind: 'quiz' }>): Promise<Blob> {
  const { c, g } = sheet();
  await FONTS(`${p.date}${p.score}${tr('Киноквиз дня')}`);
  g.fillStyle = '#eeeeee';
  g.font = '500 88px Lora, serif';
  g.fillText(tr('Киноквиз дня'), SIDE, 640);
  g.fillStyle = '#b2b2b2';
  g.font = '400 40px Inter, sans-serif';
  g.fillText(p.date, SIDE, 712);
  g.fillStyle = '#eeeeee';
  g.font = '500 220px Lora, serif';
  g.fillText(p.score, SIDE - 8, 1000, WIDE);
  const gap = 20;
  const w = (WIDE - gap * (p.hits.length - 1)) / p.hits.length;
  g.lineWidth = 4;
  g.strokeStyle = '#6f6f6f';
  p.hits.forEach((ok, i) => (ok ? g.fillRect(SIDE + i * (w + gap), 1090, w, 32) : g.strokeRect(SIDE + i * (w + gap) + 2, 1092, w - 4, 28)));
  g.fillStyle = '#b2b2b2';
  g.font = '400 40px Inter, sans-serif';
  g.fillText(tr('Пять вопросов, у всех сегодня одинаковые'), SIDE, 1210, WIDE);
  return finish(c, SIDE);
}

async function yearPicture(r: Recap): Promise<Blob> {
  const { c, g } = sheet();
  const count = films(r.films);
  const time = r.hours > 0 ? `${num(r.hours)} ${plural(r.hours, 'час', 'часа', 'часов')}` : '';
  const read = r.read ? books(r.read.books.length) : '';
  await FONTS(`${r.year}${count}${time}${read}`);
  g.fillStyle = '#eeeeee';
  g.font = '500 200px Lora, serif';
  g.fillText(String(r.year), X - 8, 376);
  g.font = '400 44px Inter, sans-serif';
  g.fillStyle = '#b2b2b2';
  g.fillText([count, time, read].filter(Boolean).join(', '), X, 456);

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
  return finish(c, X);
}
