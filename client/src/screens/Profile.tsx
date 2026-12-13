import { api, type Me } from '../api/index.ts';
import { resetDemo } from '../api/demo.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural, rating } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Histogram } from '../ui/Histogram.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../icons-data.ts';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

export function Profile({ me }: { me: Me }) {
  const nav = useNav();
  useChrome({});
  const d = useLoad(async () => {
    const [scale, want] = await Promise.all([api.scale(), api.want()]);
    return { scale, want };
  }, []);
  const year = new Date().getFullYear();

  return (
    <main className="screen">
      <div className="row" style={{ gap: 16 }}>
        <span
          className="D"
          style={{ width: 56, height: 56, borderRadius: 28, background: 'var(--raised)', border: '1.5px solid var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, flex: 'none' }}
          aria-hidden="true"
        >
          {me.name.slice(0, 1)}
        </span>
        <h1 className="D h1 grow" style={{ fontSize: 28, lineHeight: '30px' }}>{me.name}</h1>
      </div>

      {d.error && !d.data ? <ErrorBox error={d.error} retry={d.reload} /> : null}
      {!d.data && !d.error ? <Skeleton rows={2} /> : null}

      {d.data && (
        <section className="card" aria-label="Моя шкала">
          <div className="between">
            <h2 className="lb">Моя шкала</h2>
            {d.data.scale.mean != null && <span className="sm t3 num">средняя {rating(Math.round(d.data.scale.mean * 100) / 100)}</span>}
          </div>
          {d.data.scale.state.ready ? (
            <>
              <Histogram counts={d.data.scale.counts} height={72} />
              <div className="between sm t3 num">
                <span>0,5</span>
                <span>
                  {num(d.data.scale.state.total)} {plural(d.data.scale.state.total, 'оценка', 'оценки', 'оценок')}
                </span>
                <span>5</span>
              </div>
              <p className="sm t2">Каждая новая оценка встаёт на эту кривую: «4,5 — выше 93% твоих»</p>
            </>
          ) : (
            <p className="t2">
              Шкала появится после 10 оценок, среди которых минимум 4 разных. Сейчас {d.data.scale.state.total}{' '}
              {plural(d.data.scale.state.total, 'оценка', 'оценки', 'оценок')}
            </p>
          )}
        </section>
      )}

      <nav aria-label="Разделы профиля" className="col">
        <Row icon="want" text="Хочу посмотреть" hint={d.data ? String(d.data.want.items.length) : ''} onClick={() => nav.push({ name: 'want' })} />
        <Row icon="rate" text={`Итоги ${year}`} onClick={() => nav.push({ name: 'recap', year })} />
        <Row icon="film" text="Импорт из Letterboxd" onClick={() => nav.push({ name: 'import' })} />
      </nav>

      {api.demo && (
        <div className="card" style={{ gap: 12 }}>
          <p className="sm t2">
            Это демо: данные выдуманные и хранятся только в этом браузере. Откройте приложение из бота в Telegram, чтобы записывать по-настоящему
          </p>
          <button
            className="btn"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => {
              resetDemo();
              location.reload();
            }}
          >
            Сбросить демо
          </button>
        </div>
      )}

      <p className="sm t3">Данные о фильмах — TMDB</p>
    </main>
  );
}

function Row({ icon, text, hint, onClick }: { icon: IconName; text: string; hint?: string; onClick: () => void }) {
  return (
    <button className="list-row short" onClick={onClick}>
      <Icon name={icon} />
      <span className="grow">{text}</span>
      {hint && <span className="sm t3 num">{hint}</span>}
      <Icon name="chevron" size={20} />
    </button>
  );
}
