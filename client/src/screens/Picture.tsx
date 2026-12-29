import { useEffect, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { hasStories, haptic, shareStory } from '../tg.ts';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { draw, type Pic } from '../pictures.ts';
import { tr } from '../i18n.ts';

const TITLE = { year: tr('Картинка года'), block: tr('Картинка для истории'), review: tr('Картинка рецензии'), quiz: tr('Картинка квиза') };

// Картинка 9:16: посмотреть, выложить в историю или получить файлом от бота
export function Picture({ of }: { of: Pic }) {
  const nav = useNav();
  const toast = useToast();
  const [pic, setPic] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'story' | 'chat' | null>(null);
  const [sent, setSent] = useState(false);
  const [n, setN] = useState(0);

  useEffect(() => {
    let url = '';
    let alive = true;
    setError(null);
    draw(of).then((blob) => alive && setPic({ blob, url: (url = URL.createObjectURL(blob)) }), (e) => alive && setError(e));
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [of, n]);

  async function run(what: 'story' | 'chat') {
    if (!pic || busy) return;
    setBusy(what);
    try {
      if (what === 'story') {
        const r = await api.putStory(of.kind, pic.blob);
        shareStory(new URL(r.path, location.origin).href, r.link);
      } else {
        await api.sendPicture(of.kind, pic.blob);
        setSent(true);
        toast({ text: tr('Картинка в чате с ботом'), icon: 'check' });
      }
      haptic.ok();
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    } finally {
      setBusy(null);
    }
  }
  const chat = { text: sent ? tr('Отправлено') : hasStories ? tr('Прислать в чат') : tr('Прислать в чат с ботом'), onClick: () => void run('chat'), disabled: sent, progress: busy === 'chat' };
  useChrome({
    back: nav.pop,
    main: !pic ? null : hasStories ? { text: tr('В историю'), onClick: () => void run('story'), progress: busy === 'story' } : chat,
    secondary: pic && hasStories ? chat : null,
  });

  return (
    <main className="screen">
      <h1>{TITLE[of.kind]}</h1>
      {!hasStories && <p className="note">{tr('Бот пришлёт её файлом без сжатия: перешли друзьям или поставь в историю')}</p>}
      {of.kind === 'review' && of.spoiler && <p className="note">{tr('В рецензии спойлер, на картинке он виден')}</p>}
      {error ? <ErrorBox error={error} retry={() => setN((x) => x + 1)} /> : pic
        ? <img className="yr-pic" src={pic.url} alt={TITLE[of.kind]} />
        : <div className="yr-pic skel" role="status" aria-label={tr('Рисуем')} />}
    </main>
  );
}
