import { useState } from 'react';
import { api, type MyBook } from '../api/index.ts';
import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Head } from './Head.tsx';

const start = Math.random(); // каждый раз при открытии приложения своя цитата
const NEAR = 8; // к скольким последним книгам предлагаем добавить цитату

// Одна сохранённая цитата прямо на странице, кнопкой — другая
export function QuoteCard({ total, all, onNote }: { total: number; all: MyBook[]; onNote: (b: MyBook) => void }) {
  const nav = useNav();
  const d = useLoad(() => api.notes.all(0), [total], 'quotes');
  const [step, setStep] = useState(0);
  const [choose, setChoose] = useState(false);
  const list = d.data?.items.filter((n) => n.quote) ?? [];
  const n = list[(Math.floor(start * list.length) + step) % list.length];
  if (!n) return null;
  const near = [...all.filter((b) => b.status === 'in_progress'), ...all.filter((b) => b.status === 'done')].slice(0, NEAR);
  const add = () => (near.length === 1 ? onNote(near[0]!) : setChoose(true));
  return (
    <>
      <Head title={tr('Цитаты')} n={total} onAll={() => nav.push({ name: 'notes' })} add={tr('Сохранить цитату')} onAdd={near.length ? add : undefined} />
      <div className="row quote">
        <button className="col grow" onClick={() => nav.push({ name: 'book', id: n.workId })}>
          <span className="serif t20" aria-live="polite">{/^[«„“"]/.test(n.body) ? n.body : `«${n.body}»`}</span>
          <span className="note">{[n.title, n.page && tr('с. {0}', num(n.page))].filter(Boolean).join(' · ')}</span>
        </button>
        {list.length > 1 && <button className="ib" aria-label={tr('Другая цитата')} onClick={() => (haptic.select(), setStep(step + 1))}><Icon name="rewatch" /></button>}
      </div>
      {choose && <Actions title={tr('Из какой книги?')} onClose={() => setChoose(false)} items={near.map((b) => ({ text: b.title, icon: 'book', onClick: () => (setChoose(false), onNote(b)) }))} />}
    </>
  );
}
