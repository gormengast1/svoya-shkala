import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';

// Книга, которой нет ни в одной базе: часто так с узбекскими изданиями.
export function OwnBook({ title: start }: { title: string }) {
  const nav = useNav();
  const toast = useToast();
  const [title, setTitle] = useState(start);
  const [author, setAuthor] = useState('');
  const [pages, setPages] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const { id } = await api.addOwnBook({ title: title.trim(), author: author.trim(), pages: Number(pages) || null });
      haptic.ok();
      nav.pop();
      nav.push({ name: 'book', id });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, 'Не получилось добавить') });
      setSaving(false);
    }
  }
  useChrome({ back: nav.pop, main: { text: 'Добавить', onClick: save, disabled: !title.trim(), progress: saving } });

  const field = (label: string, value: string, set: (v: string) => void, extra: object = {}) => (
    <label className="col" style={{ gap: 8 }}>
      <span className="note">{label}</span>
      <input className="fld" value={value} onChange={(e) => set(e.target.value)} autoComplete="off" {...extra} />
    </label>
  );
  return (
    <main className="screen">
      <h1>Своя книга</h1>
      <p className="note">Её увидишь только ты. Фото обложки можно поставить на карточке.</p>
      {field('Название', title, setTitle, { maxLength: 200 })}
      {field('Автор', author, setAuthor, { maxLength: 200 })}
      {field('Сколько страниц', pages, (v) => setPages(v.replace(/\D/g, '').slice(0, 4)), { inputMode: 'numeric' })}
    </main>
  );
}
