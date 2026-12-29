import { useState } from 'react';
import { api } from '../api/index.ts';
import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { NoteRow } from '../screens/NoteSheet.tsx';

const start = Math.random(); // каждый раз при открытии приложения своя цитата

// Одна сохранённая цитата, кнопкой — другая
export function QuoteCard({ total }: { total: number }) {
  const nav = useNav();
  const d = useLoad(() => api.notes.all(0), [total], 'quotes');
  const [step, setStep] = useState(0);
  const list = d.data?.items.filter((n) => n.quote) ?? [];
  const n = list[(Math.floor(start * list.length) + step) % list.length];
  if (!n) return null;
  return (
    <>
      <Sec title={tr('Цитаты')} link={tr('Все {0}', num(total))} onClick={() => nav.push({ name: 'notes' })} />
      <div className="list quote">
        <NoteRow n={n} book onClick={() => nav.push({ name: 'book', id: n.workId })} />
        {list.length > 1 && <button onClick={() => (haptic.select(), setStep(step + 1))}><Icon name="rewatch" /><span className="grow t16">{tr('Другая цитата')}</span></button>}
      </div>
    </>
  );
}
