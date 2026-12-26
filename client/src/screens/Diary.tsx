import { useEffect, useMemo, useState } from 'react';
import { api, type DiaryItem } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { MONTHS_NOM, num, plural, rating } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useTick } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';

export function Diary() {
  const nav = useNav();
  const tick = useTick();
  useChrome({});
  const [items, setItems] = useState<DiaryItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    api.diary(0).then(
      (d) => {
        if (!alive) return;
        setItems([...api.pendingDiary(), ...d.items]);
        setTotal(d.total);
        setNext(d.next);
        setErr(null);
      },
      (e) => alive && setErr(e),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  async function loadMore() {
    if (next == null) return;
    setMore(true);
    try {
      const d = await api.diary(next);
      setItems((x) => [...(x ?? []), ...d.items]);
      setNext(d.next);
    } catch (e) {
      setErr(e);
    } finally {
      setMore(false);
    }
  }

  // по месяцам, поиск — по загруженному
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = (items ?? []).filter((e) => !s || e.title.toLowerCase().includes(s));
    const g: { key: string; label: string; items: DiaryItem[] }[] = [];
    const thisYear = new Date().getFullYear();
    for (const e of list) {
      const key = e.watchedOn?.slice(0, 7) ?? 'none';
      let last = g[g.length - 1];
      if (!last || last.key !== key) {
        const [y, m] = key.split('-').map(Number);
        const label = key === 'none' ? 'Без даты' : `${MONTHS_NOM[m! - 1]}${y !== thisYear ? ` ${y}` : ''}`;
        last = { key, label, items: [] };
        g.push(last);
      }
      last.items.push(e);
    }
    return g;
  }, [items, q]);

  return (
    <main className="screen">
      <div className="col" style={{ gap: 16 }}>
        <div className="between">
          <h1 className="D h1">Дневник</h1>
          {total > 0 && (
            <span className="sm t3 num">
              {num(total)} {plural(total, 'запись', 'записи', 'записей')}
            </span>
          )}
        </div>
        {(items?.length ?? 0) > 8 && (
          <label className="input">
            <Icon name="search" size={20} />
            <input type="search" placeholder="Поиск" aria-label="Поиск по дневнику" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
      </div>

      {err && !items ? <ErrorBox error={err} /> : null}
      {!items && !err ? <Skeleton rows={7} /> : null}
      {items && items.length === 0 && (
        <Empty title="Здесь будут твои фильмы">
          <p className="t2 sm">Запиши первый фильм через «+» или перенеси историю из Letterboxd</p>
          <button className="btn" onClick={() => nav.push({ name: 'import' })}>
            Импорт из Letterboxd
          </button>
        </Empty>
      )}

      {(items ?? [])
        .filter((e) => e.refused)
        .map((e) => (
          <div key={e.id} className="card" role="alert">
            <p>
              «{e.title}» не записался: {e.refused}
            </p>
            <div className="row">
              <button className="btn" onClick={() => (api.retryPending(e.id), bump())}>
                Отправить ещё раз
              </button>
              <button className="btn" onClick={() => void api.deleteEntry(e.id).then(bump)}>
                Убрать
              </button>
            </div>
          </div>
        ))}

      {groups.map((g) => (
        <section key={g.key} className="col">
          <div className="between">
            <h2 className="lb">{g.label}</h2>
            <span className="sm t3 num">{g.items.length}</span>
          </div>
          {g.items.map((e) => (
            <button key={e.id} className="list-row" onClick={() => nav.push({ name: 'film', id: e.workId })}>
              <span className="D num" style={{ width: 28, fontSize: 18, flex: 'none' }}>
                {e.watchedOn ? e.watchedOn.slice(8, 10) : '—'}
              </span>
              <Poster title={e.title} path={e.poster} w={32} />
              <span className="col grow">
                <span className="ell">{e.title}</span>
                <span className="sm t2 num">
                  {[
                    e.rating != null ? rating(e.rating) : null,
                    e.rewatch ? 'пересмотр' : null,
                    e.inCinema ? 'в зале' : null,
                    e.hasReview ? 'рецензия' : null,
                  ]
                    .filter(Boolean)
                    .map((s, i) => (
                      <span key={i}>
                        {i > 0 && ' · '}
                        <span className="seg">{s}</span>
                      </span>
                    ))}
                </span>
              </span>
              {e.liked && <Icon name="like-solid" size={18} />}
              {e.pending && (
                <span className="sm t2 row" style={{ gap: 4 }}>
                  <Icon name="offline" size={16} />
                  {e.refused ? 'не принято' : 'ждёт отправки'}
                </span>
              )}
            </button>
          ))}
        </section>
      ))}

      {next != null && !q && (
        <button className="btn" onClick={loadMore} disabled={more}>
          {more ? 'Загружаем…' : 'Показать ещё'}
        </button>
      )}
    </main>
  );
}
