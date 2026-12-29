import { useState } from 'react';
import { MOODS, PACES, toggleFelt, type Felt } from '@domain/felt.ts';
import { api, type MyBook } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { daysBetween, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { useAct } from '../people/bits.tsx';
import { Chip } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';

export const FELT_NAMES: Record<Felt, string> = {
  light: tr('Лёгкая'), funny: tr('Смешная'), touching: tr('Трогательная'), sad: tr('Грустная'), dark: tr('Мрачная'), tense: tr('Напряжённая'), clever: tr('Умная'), hopeful: tr('С надеждой'), strange: tr('Странная'),
  fast: tr('Быстрая'), even: tr('Ровная'), slow: tr('Медленная'),
};
// «Грустная, умная, медленная»
export const feltText = (l: readonly Felt[]) => l.map((x, i) => (i ? FELT_NAMES[x].toLowerCase() : FELT_NAMES[x])).join(', ');

// Какой была книга: несколько слов вместо жанра, которого в базах книг нет
export function FeltSheet({ id, title, now, onClose }: { id: string; title: string; now: Felt[]; onClose: () => void }) {
  const { busy, act } = useAct();
  const [on, setOn] = useState(now);
  const save = () => void act(() => api.markBook(id, { felt: on }), tr('Запомнили'), () => api.markBook(id, { felt: now })).then((ok) => ok && onClose());
  useChrome({ back: onClose, main: { text: tr('Сохранить слова'), progress: busy, onClick: save } });
  const group = (label: string, list: readonly Felt[]) => (
    <div className="col" role="group" aria-label={label}>
      <span className="note">{label}</span>
      <div className="chips wrap">{list.map((x) => <Chip key={x} on={on.includes(x)} onClick={() => setOn(toggleFelt(on, x))}>{FELT_NAMES[x]}</Chip>)}</div>
    </div>
  );
  return (
    <Sheet label={tr('Какой она была?')} onClose={onClose}>
      <SheetHead title={tr('Какой она была?')} note={title} onClose={onClose} />
      {group(tr('Настроение, до трёх слов'), MOODS)}
      {group(tr('Темп'), PACES)}
    </Sheet>
  );
}

const SKIP = 'kk.felt.skip';
const FRESH = 14;

// На вкладке: спросить о книге, которую только что дочитал. Закрыл — больше про неё не спрашиваем
export function FeltAsk({ all }: { all: MyBook[] }) {
  const [skip, setSkip] = useState(() => localStorage.getItem(SKIP));
  const [open, setOpen] = useState(false);
  const last = (b: MyBook) => b.dones?.at(-1) ?? '';
  const b = all.filter((x) => x.status === 'done' && last(x)).sort((x, y) => last(y).localeCompare(last(x)))[0];
  if (!b || b.felt?.length || b.id === skip || daysBetween(last(b), today()) > FRESH) return null;
  const close = () => {
    localStorage.setItem(SKIP, b.id);
    setSkip(b.id);
  };
  return (
    <>
      <div className="row">
        <button className="row grow" style={{ minHeight: 60 }} onClick={() => setOpen(true)}>
          <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={40} />
          <span className="col grow" style={{ gap: 0 }}>
            <b className="t16 two">{tr('Какой была «{0}»?', b.title)}</b>
            <span className="note">{tr('Пара слов, чтобы потом вспомнить')}</span>
          </span>
        </button>
        <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Не спрашивать про эту книгу')} onClick={close}><Icon name="close" /></button>
      </div>
      {open && <FeltSheet id={b.id} title={b.title} now={[]} onClose={() => setOpen(false)} />}
    </>
  );
}
