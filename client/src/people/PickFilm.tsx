import type { ReactNode } from 'react';
import { api, type TmdbLite } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import type { IconName } from '../icons-data.ts';
import { useFound } from '../screens/Search.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';

export interface Picked { id?: string; tmdbId?: number | null; title: string; year: number | null; poster: string | null }
// Номер у нас: найденный в TMDB сначала заводим
export const ours = async (w: Picked) => w.id ?? (await api.addTmdb(w.tmdbId!)).id;
export const keyOf = (w: Picked) => w.id ?? w.tmdbId!;

export function FilmRow({ w, icon, off, onClick }: { w: Picked; icon: IconName; off?: boolean; onClick: () => void }) {
  return (
    <button disabled={off} onClick={onClick}>
      <Poster title={w.title} path={w.poster} w={40} />
      <span className="grow">
        <b className="t16" lang={titleLang} style={{ display: 'block' }}>{w.title}</b>
        <span className="note">{w.year}</span>
      </span>
      <Icon name={icon} size={16} />
    </button>
  );
}

// Поле «какой фильм» и находки под ним. Пока пусто, под полем то, что дали в children
export function PickFilm({ text, setText, label, busy = false, taken = [], miss, onPick, children }: {
  text: string; setText: (s: string) => void; label: string; busy?: boolean; taken?: Picked[]; miss?: ReactNode; onPick: (w: Picked) => void; children?: ReactNode;
}) {
  const q = text.trim();
  const f = useFound(q, 300, async (s) => {
    const r = await api.search(s, 'film');
    return [...r.local, ...r.external] as Picked[];
  });
  const has = (w: Picked) => taken.some((t) => (t.id && t.id === w.id) || (t.tmdbId && t.tmdbId === w.tmdbId));
  return (
    <>
      <input className="fld" type="search" enterKeyHint="search" autoComplete="off" placeholder={label} aria-label={label} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
      {miss}
      {q.length < 2 ? children
        : f.error ? <ErrorBox error={f.error} retry={f.retry} />
          : !f.data ? <Skeleton rows={4} />
            : !f.data.length ? <Empty title={tr('Ничего не нашлось')}><p className="note">{tr('Проверь название или напиши его в оригинале')}</p></Empty>
              : <div className="list" aria-busy={busy}>{f.data.map((w) => <FilmRow key={keyOf(w)} w={w} icon={has(w) ? 'check' : 'plus'} off={busy || has(w)} onClick={() => onPick(w)} />)}</div>}
    </>
  );
}
