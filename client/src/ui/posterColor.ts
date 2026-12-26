// Цвет экрана от постера. Считаем в OKLab: яркость там совпадает с тем, что видит глаз,
// поэтому можно задать её границы и текст останется читаемым на любом постере.

export interface PosterTone {
  hue: number; // самый заметный цвет: акцент
  chroma: number;
  baseHue: number; // средний цвет: фон и серые
  baseChroma: number;
}
export const NEUTRAL: PosterTone = { hue: 30, chroma: 0.12, baseHue: 80, baseChroma: 0.01 };

type Lab = [number, number, number];
type Pixels = ArrayLike<number>; // RGBA подряд

const linear = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

export function toLab(R: number, G: number, B: number): Lab {
  const r = linear(R);
  const g = linear(G);
  const b = linear(B);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export function fromLab([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const deg = (b: number, a: number) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
const apart = (x: number, y: number) => Math.abs(((x - y + 540) % 360) - 180);

export function toneOf(px: Pixels): PosterTone {
  const n = px.length / 4;
  const dots: { h: number; c: number; w: number }[] = [];
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < px.length; i += 4) {
    const [L, a, b] = toLab(px[i]!, px[i + 1]!, px[i + 2]!);
    sa += a;
    sb += b;
    const c = Math.hypot(a, b);
    // серое не голосует, слишком тёмное и светлое почти не голосует
    const w = Math.max(0, c - 0.025) * Math.min(1, Math.max(0.1, 1 - Math.abs(L - 0.5) * 1.4));
    if (w > 0) dots.push({ h: deg(b, a), c, w });
  }
  let hue = NEUTRAL.hue;
  let best = 0;
  for (let h = 0; h < 360; h += 10) {
    let v = 0;
    for (const d of dots) v += d.w * Math.max(0, 1 - apart(d.h, h) / 28);
    if (v > best) {
      best = v;
      hue = h;
    }
  }
  let cw = 0;
  let w = 0;
  for (const d of dots) {
    if (apart(d.h, hue) >= 28) continue;
    cw += d.c * d.w;
    w += d.w;
  }
  const enough = Math.min(1, best / (n * 0.0022)); // чёрно-белому постеру цвет не приписываем
  return {
    hue,
    chroma: w ? Math.min(0.17, cw / w) * enough : 0,
    baseHue: Math.round(deg(sb / n, sa / n)),
    baseChroma: Math.hypot(sa / n, sb / n),
  };
}

// Подложка: тот же постер, но яркость сжата в границы, где текст всегда читается.
const RANGE = { dark: [0.1, 0.52, 1.3], light: [0.8, 0.95, 1.05] } as const;
export function backdropOf(px: Pixels, scheme: 'light' | 'dark'): Uint8ClampedArray<ArrayBuffer> {
  const [lo, hi, sat] = RANGE[scheme];
  const out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const [L, a, b] = toLab(px[i]!, px[i + 1]!, px[i + 2]!);
    const [r, g, bl] = fromLab([lo + (hi - lo) * L, a * sat, b * sat]);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = bl;
    out[i + 3] = 255;
  }
  return out;
}

const hex = (rgb: readonly number[]) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');

export function averageHex(px: Pixels, from = 0, to = px.length): string {
  const s = [0, 0, 0];
  for (let i = from; i < to; i += 4) for (let k = 0; k < 3; k++) s[k]! += px[i + k]!;
  return hex(s.map((v) => Math.round((v * 4) / (to - from))));
}

// Фон экрана тем же расчётом, что в film.css (--bg): Telegram красит низ окна только по #RRGGBB.
export function screenHex(t: PosterTone, scheme: 'light' | 'dark'): string {
  const [L, C] = scheme === 'dark' ? [0.165, Math.min(t.baseChroma * 0.5, 0.024)] : [0.972, Math.min(t.baseChroma * 0.28, 0.014)];
  const h = (t.baseHue * Math.PI) / 180;
  return hex(fromLab([L, C * Math.cos(h), C * Math.sin(h)]));
}
