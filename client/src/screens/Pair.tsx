import { useEffect, useState } from 'react';
import { api, type Pair as Data } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { films, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { haptic, shareLink } from '../tg.ts';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { titleLang, tr } from '../i18n.ts';

const AT_ONCE = 3;

// Выбор вдвоём: один зовёт ссылкой, второй соглашается, и оба видят только общее из «Хочу посмотреть»
export function Pair({ code: given }: { code?: string }) {
  const [made, setMade] = useState<{ code: string; link: string } | null>(null);
  const code = given ?? made?.code;
  return code ? <Room code={code} link={made?.link} /> : <Invite onMade={setMade} />;
}

const send = (link: string) => shareLink(link, tr('Давай выберем фильм вдвоём'));

function Invite({ onMade }: { onMade: (p: { code: string; link: string }) => void }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  useChrome({ back: nav.pop });
  async function invite() {
    setBusy(true);
    try {
      const p = await api.createPair();
      send(p.link);
      onMade(p);
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
      setBusy(false);
    }
  }
  return (
    <main className="screen">
      <h1>{tr('Вдвоём')}</h1>
      <p className="t16">{tr('Отправь ссылку тому, с кем смотришь. Когда он согласится, вы оба увидите фильмы, которые есть у вас обоих в «Хочу посмотреть».')}</p>
      <p className="note">{tr('Видно только общее и имя. Ссылка живёт сутки, прийти по ней может один человек.')}</p>
      <div className="btns"><button className="btn btn-main" disabled={busy} onClick={() => void invite()}>{tr('Отправить ссылку')}</button></div>
    </main>
  );
}

function Room({ code, link }: { code: string; link?: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useLoad(() => api.pair(code), [code]);
  const [joined, setJoined] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const p = d.data?.state === 'ready' ? d.data : (joined ?? d.data);
  useChrome({ back: nav.pop });

  // ждём второго: заглядываем раз в пять секунд, пока экран открыт
  const waiting = p?.state === 'waiting';
  useEffect(() => {
    if (!waiting || d.loading) return;
    const t = window.setTimeout(() => !document.hidden && d.reload(), 5000);
    const back = () => !document.hidden && d.reload();
    document.addEventListener('visibilitychange', back);
    return () => (window.clearTimeout(t), document.removeEventListener('visibilitychange', back));
  }, [waiting, d.loading, d.reload]);

  async function join() {
    setBusy(true);
    try {
      setJoined(await api.joinPair(code));
      haptic.ok();
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <h1>{tr('Вдвоём')}</h1>
      {!p && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {p?.state === 'waiting' && (
        <div className="card">
          <h2>{tr('Ждём второго')}</h2>
          <p className="note">{tr('Экран обновится сам. Если закроешь, бот напишет, когда по ссылке придут.')}</p>
          {link && <div className="btns"><button className="btn" onClick={() => send(link)}>{tr('Отправить ещё раз')}</button></div>}
        </div>
      )}
      {p?.state === 'invited' && (
        <div className="card">
          <h2>{tr('{0} зовёт выбрать фильм', p.name)}</h2>
          <p className="note">{tr('Вы оба увидите фильмы, которые есть у вас обоих в «Хочу посмотреть», и имена друг друга. Остальной список не виден.')}</p>
          <div className="btns"><button className="btn btn-main" disabled={busy} onClick={() => void join()}>{tr('Показать общее')}</button></div>
        </div>
      )}
      {p?.state === 'ready' && <Common p={p} />}
    </main>
  );
}

function Common({ p }: { p: Extract<Data, { state: 'ready' }> }) {
  const nav = useNav();
  const [from, setFrom] = useState(0);
  if (!p.films.length) {
    return (
      <div className="card">
        <h2>{tr('Общих фильмов пока нет')}</h2>
        <p className="note">{tr('Добавьте каждый по нескольку фильмов в «Хочу посмотреть» и откройте ссылку ещё раз')}</p>
        <div className="btns"><button className="btn" onClick={() => nav.push({ name: 'search', kind: 'film' })}>{tr('Найти фильм')}</button></div>
      </div>
    );
  }
  return (
    <>
      <p className="note">{tr('Ты и {0}. Общих: {1}', p.name, films(p.total))}</p>
      <div className="list">
        {p.films.slice(from, from + AT_ONCE).map((w) => (
          <button key={w.id} onClick={() => nav.push({ name: 'film', id: w.id })}>
            <Poster title={w.title} path={w.poster} w={56} />
            <span className="col grow">
              <b className="t16" lang={titleLang}>{w.title}</b>
              <span className="note">{[w.year, w.runtime && span(w.runtime)].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
        ))}
      </div>
      {p.films.length > AT_ONCE && (
        <div className="btns"><button className="btn" onClick={() => (haptic.select(), setFrom(from + AT_ONCE < p.films.length ? from + AT_ONCE : 0))}>{tr('Ещё три')}</button></div>
      )}
      <p className="note">{tr('Тройки у вас одинаковые: можно обсуждать')}</p>
    </>
  );
}
