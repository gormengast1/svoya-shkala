import { useState } from 'react';
import { tr } from '../i18n.ts';

// Экспорт Letterboxd хранит рецензии с разметкой: оставляем текст и переносы, теги выбрасываем.
export function plain(html: string): string {
  const text = html.replace(/<br\s*\/?>|<\/p>\s*(?=<p)/gi, '\n').replace(/<\/?(?:p|b|i|em|strong|a|blockquote|del|s|u)\b[^>]*>/gi, '');
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (_, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n]!).trim();
}

export function ReviewText({ body, spoiler }: { body: string; spoiler: boolean }) {
  const [open, setOpen] = useState(false);
  const text = plain(body);
  const long = text.length > 420;
  if (spoiler && !open) return <button className="link" style={{ textAlign: 'left' }} onClick={() => setOpen(true)}>{tr('Есть спойлеры. Показать')}</button>;
  return (
    <div className="text">
      {long && !open ? `${text.slice(0, 360).replace(/\s+\S*$/, '')}…` : text}
      {long && !open && <button className="link" style={{ display: 'block' }} onClick={() => setOpen(true)}>{tr('Читать дальше')}</button>}
    </div>
  );
}
