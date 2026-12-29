import { test } from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { spineOf } from '../src/domain/spine.ts';
import { decode } from '../src/services/spines.ts';

// верх одного цвета, низ другого
const picture = (top: number[], bottom: number[], share: number) => {
  const [width, height] = [60, 90];
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...(i < width * height * share ? top : bottom), 255], i * 4);
  return { data, width, height };
};

test('корешок: главный цвет и второй', () => {
  assert.deepEqual(spineOf(picture([200, 16, 46], [255, 255, 255], 0.7)), ['c8102e', 'ffffff']);
  assert.equal(spineOf(picture([200, 16, 46], [128, 128, 128], 0.45))![0], 'c8102e'); // яркого чуть меньше, но обложка красная
  assert.equal(spineOf({ data: new Uint8Array(0), width: 0, height: 0 }), null);
});

test('корешок из JPEG, а битый файл или PNG не роняет', () => {
  const [a] = decode(jpeg.encode({ ...picture([20, 60, 200], [250, 250, 250], 0.8), data: Buffer.from(picture([20, 60, 200], [250, 250, 250], 0.8).data) }, 90).data)!;
  assert.ok(Math.abs(parseInt(a.slice(4), 16) - 200) < 12, a);
  assert.equal(decode(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])), null);
  assert.equal(decode(Buffer.from('\x89PNG\r\n')), null);
});
