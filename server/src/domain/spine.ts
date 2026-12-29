// Цвета корешка из картинки обложки: главный и второй. Без базы и сети.

export type Spine = [string, string]; // «rrggbb»

const hex = (c: number[]) => c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const apart = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

// data — RGBA подряд. Близкие цвета складываем в одну ячейку и берём самую большую;
// яркому помогаем: на глаз обложка «красная», даже если серого на ней чуть больше.
export function spineOf({ data, width, height }: { data: Uint8Array; width: number; height: number }): Spine | null {
  const total = width * height;
  if (!total || data.length < total * 4) return null;
  const step = Math.max(1, Math.floor(Math.sqrt(total / 10_000)));
  const cells = new Map<number, [number, number, number, number]>();
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const c = cells.get(key) ?? [0, 0, 0, 0];
      c[0] += r; c[1] += g; c[2] += b; c[3]++;
      cells.set(key, c);
    }
  }
  const list = [...cells.values()].map(([r, g, b, n]) => {
    const rgb = [r / n, g / n, b / n];
    return { rgb, weight: n * (1 + (Math.max(...rgb) - Math.min(...rgb)) / 128) };
  });
  const top = list.reduce((a, b) => (b.weight > a.weight ? b : a));
  const second = list.reduce((a, b) => (b.weight * apart(b.rgb, top.rgb) > a.weight * apart(a.rgb, top.rgb) ? b : a));
  return [hex(top.rgb), hex(second.rgb)];
}
