import { useState } from 'react';
import { api, type TmdbLite } from '../api/index.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { Icon } from './Icon.tsx';
import { Marks } from './Marks.tsx';
import { Poster } from './Poster.tsx';
import { useToast } from './Toast.tsx';

type Item = TmdbLite & { seen?: boolean; rating?: number | null; role?: string | null };

// Фильмы, которых у нас может ещё не быть: заводим при первом открытии
export function TmdbFilms({ items, grid = false, kind = 'film' }: { items: Item[]; grid?: boolean; kind?: 'film' | 'series' }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function open(tmdbId: number) {
    setBusy(true);
    try {
      nav.push({ name: 'film', id: (await api.addTmdb(tmdbId, kind)).id });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось открыть') });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={grid ? 'grid' : 'rail'} aria-busy={busy}>
      {items.map((w) => (
        <button key={w.tmdbId} className="tile" disabled={busy} onClick={() => void open(w.tmdbId)}>
          <Poster title={w.title} path={w.poster} big />
          <b lang={titleLang}>{w.title}</b>
          {w.rating != null ? <Marks rating={w.rating} size={12} /> : (
            <span className="note row" style={{ gap: 4 }}>{w.seen && <Icon name="watched" size={14} />}{w.seen ? tr('Смотрел') : w.year}</span>
          )}
          {w.role && <span className="note two">{w.role}</span>}
        </button>
      ))}
    </div>
  );
}
