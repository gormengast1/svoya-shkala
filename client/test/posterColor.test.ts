import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageHex, backdropOf, fromLab, screenHex, toLab, toneOf } from '../src/ui/posterColor.ts';

const fill = (n: number, f: (i: number) => [number, number, number]) => Array.from({ length: n }, (_, i) => [...f(i), 255]).flat();
const lum = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

test('OKLab туда и обратно', () => {
  for (const c of [[0, 0, 0], [255, 255, 255], [200, 30, 60], [12, 140, 220]] as const) assert.deepEqual(fromLab(toLab(...c)), [...c]);
});

test('акцент: красное пятно на сером постере', () => {
  const t = toneOf(fill(2400, (i) => (i % 6 ? [90, 90, 92] : [205, 40, 40])));
  assert.ok(t.hue >= 10 && t.hue <= 40, `оттенок ${t.hue}`);
  assert.ok(t.chroma > 0.1);
});

test('чёрно-белому постеру цвет не приписываем', () => {
  const t = toneOf(fill(2400, (i) => [i % 256, i % 256, i % 256]));
  assert.ok(t.chroma < 0.01 && t.baseChroma < 0.01);
  assert.ok(Number.isFinite(t.baseHue));
});

test('текст читается на подложке любого постера, 4,5:1 и выше', () => {
  // тот же цвет текста, что --ink в film.css
  const ink = { dark: lum(fromLab([0.965, 0, 0])), light: lum(fromLab([0.22, 0, 0])) };
  for (const c of [[0, 0, 0], [255, 255, 255], [255, 230, 0], [0, 60, 255], [255, 0, 80], [0, 200, 90]] as const)
    for (const scheme of ['dark', 'light'] as const) {
      const out = [...backdropOf([...c, 255], scheme)].slice(0, 3);
      const k = contrast(lum(out), ink[scheme]);
      assert.ok(k >= 4.5, `${scheme} ${c}: ${k.toFixed(2)}`);
    }
});

test('цвета для Telegram в виде #rrggbb', () => {
  assert.match(screenHex({ hue: 0, chroma: 0, baseHue: 200, baseChroma: 0.1 }, 'dark'), /^#[0-9a-f]{6}$/);
  assert.equal(averageHex([0, 0, 0, 255, 255, 255, 255, 255]), '#808080');
});
