import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';
import { tr } from '../i18n.ts';

// Книга, которой нет ни в одной базе: часто так с узбекскими изданиями.
export function OwnBook({ title: start }: { title: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useDraft(`own.${start}`, JSON.stringify({ title: start, author: '', pages: '' }));
  const f = JSON.parse(d.text) as { title: string; author: string; pages: string };
  const set = (p: Partial<typeof f>) => (form.ok(), d.set(JSON.stringify({ ...f, ...p })));
  const form = useMiss();
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.need('title', !!f.title.trim(), tr('Напиши название книги'))) return;
    setSaving(true);
    try {
      const { id } = await api.addOwnBook({ title: f.title.trim(), author: f.author.trim(), pages: Number(f.pages) || null });
      d.done();
      haptic.ok();
      nav.pop();
      nav.push({ name: 'book', id });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не получилось добавить')) });
      setSaving(false);
    }
  }
  useChrome({ back: nav.pop, main: { text: tr('Добавить книгу'), onClick: save, progress: saving } });

  const field = (label: string, value: string, write: (v: string) => void, extra: object = {}) => (
    <label className="col" style={{ gap: 8 }}>
      <span className="note">{label}</span>
      <input className="fld" value={value} onChange={(e) => write(e.target.value)} autoComplete="off" {...extra} />
    </label>
  );
  return (
    <main className="screen">
      <h1>{tr('Своя книга')}</h1>
      <p className="note">{tr('Её увидишь только ты. Фото обложки можно поставить на карточке.')}</p>
      <div className="col">
        {field(tr('Название'), f.title, (title) => set({ title }), { maxLength: 200, ...form.bind('title') })}
        <Miss of={form} at="title" />
      </div>
      {field(tr('Автор, если знаешь'), f.author, (author) => set({ author }), { maxLength: 200 })}
      {field(tr('Сколько страниц, если знаешь'), f.pages, (v) => set({ pages: v.replace(/\D/g, '').slice(0, 4) }), { inputMode: 'numeric' })}
    </main>
  );
}
