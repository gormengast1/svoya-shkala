import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel, plural, rating, todayHeading } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

export function Home() {
  const nav = useNav();
  useChrome({});
  const d = useLoad(async () => {
    const [diary, want, scale] = await Promise.all([api.diary(0), api.want(), api.scale()]);
    return { diary, want, scale, pending: api.pendingDiary() };
  }, []);

  const year = new Date().getFullYear();

  return (
    <main className="screen">
      <div className="col" style={{ gap: 4 }}>
        <span className="lb">{api.demo ? `Демо · ${todayHeading()}` : todayHeading()}</span>
        <h1 className="D h1">Твой вечер</h1>
      </div>

      {d.error && !d.data ? <ErrorBox error={d.error} retry={d.reload} /> : null}
      {!d.data && !d.error ? <Skeleton rows={5} /> : null}

      {d.data && (
        <>
          {d.data.diary.total === 0 && d.data.pending.length === 0 ? (
            <Welcome />
          ) : !d.data.scale.state.ready ? (
            <button className="card card-ink" style={{ background: 'var(--butter)', color: 'var(--on)', textAlign: 'left' }} onClick={() => nav.quickLog()}>
              <span className="lb" style={{ color: 'var(--on)' }}>Твоя шкала</span>
              <span className="D" style={{ fontSize: 24, lineHeight: '26px' }}>
                Ещё {d.data.scale.state.ratingsLeft || d.data.scale.state.distinctLeft}{' '}
                {plural(d.data.scale.state.ratingsLeft || d.data.scale.state.distinctLeft || 0, 'оценка', 'оценки', 'оценок')}
              </span>
              <span className="sm">
                {d.data.scale.state.ratingsLeft
                  ? 'и каждая оценка встанет на твою личную кривую'
                  : 'с разными значениями, и шкала готова'}
              </span>
            </button>
          ) : null}

          {d.data.want.items.length > 0 && (
            <section className="section">
              <div className="between">
                <h2 className="lb">Хочу посмотреть</h2>
                <button className="link-btn sm t3" onClick={() => nav.push({ name: 'want' })}>
                  Все {d.data.want.items.length}
                </button>
              </div>
              <div className="rail">
                {d.data.want.items.slice(0, 12).map((w) => (
                  <button
                    key={w.id}
                    onClick={() => nav.push({ name: 'film', id: w.id })}
                    className="col"
                    style={{ gap: 4, width: 82, border: 0, padding: 0, background: 'none', textAlign: 'left' }}
                  >
                    <Poster title={w.title} path={w.poster} w={82} label />
                    <span className="sm t2 ell" style={{ width: 82 }}>{w.title}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(d.data.pending.length > 0 || d.data.diary.items.length > 0) && (
            <section className="col">
              <div className="between">
                <h2 className="lb">Недавно</h2>
                <button className="link-btn sm t3" onClick={() => nav.setTab('diary')}>
                  Дневник
                </button>
              </div>
              {[...d.data.pending, ...d.data.diary.items].slice(0, 5).map((e) => (
                <button key={e.id} className="list-row" onClick={() => nav.push({ name: 'film', id: e.workId })}>
                  <Poster title={e.title} path={e.poster} w={32} />
                  <span className="col grow">
                    <span className="ell">{e.title}</span>
                    <span className="sm t2 num">
                      <span className="seg">{e.watchedOn ? dayLabel(e.watchedOn) : 'дата неизвестна'}</span>
                      {e.rating != null && <> · <span className="seg">{rating(e.rating)}</span></>}
                      {e.rewatch && <> · <span className="seg">пересмотр</span></>}
                    </span>
                  </span>
                  {e.pending && (
                    <span className="sm t2 row" style={{ gap: 4 }}>
                      <Icon name="offline" size={16} />
                      {e.refused ? 'не принято' : 'ждёт отправки'}
                    </span>
                  )}
                </button>
              ))}
            </section>
          )}

          {d.data.diary.total > 0 && (
            <button
              className="card card-ink row"
              style={{ background: 'var(--lilac)', color: 'var(--on)', flexDirection: 'row', textAlign: 'left' }}
              onClick={() => nav.push({ name: 'recap', year })}
            >
              <span className="col grow" style={{ gap: 4 }}>
                <span className="lb" style={{ color: 'var(--on)' }}>Год в кино</span>
                <span className="D" style={{ fontSize: 24, lineHeight: '26px' }}>Итоги {year}</span>
              </span>
              <Icon name="chevron" />
            </button>
          )}
        </>
      )}
    </main>
  );
}

function Welcome() {
  const nav = useNav();
  return (
    <>
      <button
        className="card card-ink"
        style={{ background: 'var(--butter)', color: 'var(--on)', textAlign: 'left', gap: 8 }}
        onClick={() => nav.push({ name: 'import' })}
      >
        <span className="lb" style={{ color: 'var(--on)' }}>За минуту</span>
        <span className="D" style={{ fontSize: 24, lineHeight: '26px' }}>Перенеси историю из Letterboxd</span>
        <span className="sm">Дневник, оценки и «Хочу» переедут сюда, и шкала сразу будет готова</span>
      </button>
      <button className="card" style={{ textAlign: 'left' }} onClick={() => nav.quickLog()}>
        <span className="D" style={{ fontSize: 20, lineHeight: '22px' }}>Или запиши первый фильм</span>
        <span className="sm t2">Нажми «+» внизу: найди фильм, поставь оценку, готово</span>
      </button>
    </>
  );
}
