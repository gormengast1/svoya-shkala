import { useState } from 'react';
import { NOTE_TEXT } from '@domain/notes.ts';
import { api, type BookNote } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { useAct } from '../people/bits.tsx';
import { Seg } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useDraft } from '../draft.ts';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Restored } from '../ui/Restored.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';

const KINDS = [tr('Цитата'), tr('Заметка')] as const;

// Цитата или своя мысль со страницей. Черновик помним: лист легко закрыть случайно.
export function NoteSheet({ book, old, onClose }: { book: { id: string; title: string; page: number }; old?: BookNote; onClose: () => void }) {
  const { busy, act } = useAct();
  const d = useDraft(`note.${old?.id ?? book.id}`, old?.body ?? '');
  const body = d.text;
  const form = useMiss();
  const [quote, setQuote] = useState(old?.quote ?? true);
  const [page, setPage] = useState(String((old ? old.page : book.page) || ''));

  async function save() {
    if (!form.need('text', !!body.trim(), old ? tr('Текст пустой. Чтобы убрать запись, нажми «Удалить»') : tr('Напиши хотя бы слово'))) return;
    const ok = await act(() => api.notes.put(old?.id ?? crypto.randomUUID(), { workId: book.id, quote, page: Number(page) || null, body: body.trim() }), quote ? tr('Цитата сохранена') : tr('Заметка сохранена'));
    if (ok) (d.done(), onClose());
  }
  const remove = () => act(() => api.notes.remove(old!.id), tr('Удалено')).then((ok) => ok && (d.done(), onClose()));
  useChrome({ back: onClose, main: { text: quote ? tr('Сохранить цитату') : tr('Сохранить заметку'), progress: busy, onClick: () => void save() } });

  return (
    <Sheet label={old ? tr('Изменить') : tr('Что сохранить?')} onClose={onClose}>
        <SheetHead title={old ? tr('Изменить') : tr('Что сохранить?')} note={book.title} onClose={onClose} />
        <Seg label={tr('Что это')} value={KINDS[quote ? 0 : 1]} options={KINDS} onChange={(k) => setQuote(k === KINDS[0])} />
        <Restored on={!!old && d.restored} onReset={d.reset} />
        <textarea className="fld" rows={5} autoFocus placeholder={quote ? tr('Строки из книги') : tr('Своя мысль о прочитанном')} aria-label={tr('Текст')} value={body} maxLength={NOTE_TEXT} onChange={(e) => (form.ok(), d.set(e.target.value))} {...form.bind('text')} />
        <Miss of={form} at="text" />
        <label className="row">
          <span className="grow note">{tr('Страница, если помнишь')}</span>
          <input className="fld" style={{ width: 96, minHeight: 48, textAlign: 'center' }} inputMode="numeric" value={page} placeholder="?" onFocus={(e) => e.target.select()} onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </label>
        <p className="note row" style={{ gap: 4 }}><Icon name="lock" size={14} />{tr('Видишь только ты')}</p>
        {old && <button className="link" disabled={busy} onClick={() => void remove()}>{quote ? tr('Удалить цитату') : tr('Удалить заметку')}</button>}
    </Sheet>
  );
}

export function NoteRow({ n, book = false, onClick }: { n: BookNote; book?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}>
      <span className="col grow">
        <span className="text">{n.quote && !/^[«„“"]/.test(n.body) ? `«${n.body}»` : n.body}</span>
        <span className="note">{[book && n.title, n.quote ? tr('Цитата') : tr('Заметка'), n.page && tr('с. {0}', num(n.page))].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  );
}
