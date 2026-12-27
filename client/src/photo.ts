import { tr } from './i18n.ts';
// Фото с телефона весит мегабайты, а обложке хватает 480 точек в ширину.
// Кадрируем под 2:3 по центру: так же её покажет полка.
const W = 480;
const H = 720;

export async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error(tr('Не получилось прочитать фото. Попробуй другое'));
    });
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.getContext('2d')!.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (!blob) throw new Error(tr('Не получилось прочитать фото. Попробуй другое'));
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
