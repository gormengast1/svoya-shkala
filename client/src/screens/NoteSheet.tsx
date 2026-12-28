import { useState } from 'react';
import { NOTE_TEXT } from '@domain/notes.ts';
import { api, type BookNote } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { useAct } from '../people/bits.tsx';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Seg } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { draft } from './LogSheet.tsx';

const KINDS = [tr('Цитата'), tr('Заметка')] as const;

// Цитата или своя мысль со страницей. Черновик помним: лист легко закрыть случайно.
export function NoteSheet({ book, old, onClose }: { book: { id: string; title: string; page: number }; old?: BookNote; onClose: () => void }) {
  const toast = useToast();
  const { busy, act } = useAct();
  const key = `note.${book.id}`;
  const [quote, setQuote] = useState(old?.quote ?? true);
  const [body, setBody] = useState(() => old?.body ?? draft.get(key));
  const [page, setPage] = useState(String((old ? old.page : book.page) || ''));
  const write = (t: string) => (old || draft.set(key, t), setBody(t));

  async function save() {
    const ok = await act(() => api.notes.put(old?.id ?? crypto.randomUUID(), { workId: book.id, quote, page: Number(page) || null, body: body.trim() }), quote ? tr('Цитата сохранена') : tr('Заметка сохранена'));
    if (!ok) return;
    if (!old) draft.set(key, '');
    onClose();
  }
  async function remove() {
    const n = old!;
    if (!(await act(() => api.notes.remove(n.id)))) return;
    onClose();
    toast({
      text: tr('Удалено'),
      action: { text: tr('Вернуть'), onClick: () => void api.notes.put(n.id, { workId: book.id, quote: n.quote, page: n.page, body: n.body }).then(bump, () => (haptic.fail(), toast({ text: tr('Не получилось вернуть') }))) },
    });
  }
  useChrome({ back: onClose, main: { text: tr('Сохранить'), disabled: !body.trim(), progress: busy, onClick: () => void save() } });

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={old ? tr('Изменить') : tr('Что сохранить?')}>
        <div className="row">
          <div className="col grow"><h2>{old ? tr('Изменить') : tr('Что сохранить?')}</h2><span className="note">{book.title}</span></div>
          <button className="ib edge" aria-label={tr('Закрыть')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <Seg label={tr('Что это')} value={KINDS[quote ? 0 : 1]} options={KINDS} onChange={(k) => setQuote(k === KINDS[0])} />
        <textarea className="fld" rows={5} autoFocus placeholder={quote ? tr('Строки из книги') : tr('Своя мысль о прочитанном')} aria-label={tr('Текст')} value={body} maxLength={NOTE_TEXT} onChange={(e) => write(e.target.value)} />
        <label className="row">
          <span className="grow note">{tr('Страница, если помнишь')}</span>
          <input className="fld" style={{ width: 96, minHeight: 48, textAlign: 'center' }} inputMode="numeric" value={page} placeholder="?" onFocus={(e) => e.target.select()} onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </label>
        <p className="note row" style={{ gap: 4 }}><Icon name="lock" size={14} />{tr('Видишь только ты')}</p>
        {old && <button className="link" disabled={busy} onClick={() => void remove()}>{quote ? tr('Удалить цитату') : tr('Удалить заметку')}</button>}
      </section>
    </>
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
