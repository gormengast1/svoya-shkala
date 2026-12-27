import { useEffect, useState } from 'react';
import { api, type Recap } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { yearPicture } from '../yearPicture.ts';
import { tr } from '../i18n.ts';

// Картинка года: посмотреть и получить её сообщением от бота
export function YearPicture({ recap }: { recap: Recap }) {
  const nav = useNav();
  const toast = useToast();
  const [pic, setPic] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [n, setN] = useState(0);

  useEffect(() => {
    let url = '';
    let alive = true;
    setError(null);
    yearPicture(recap).then((blob) => alive && setPic({ blob, url: (url = URL.createObjectURL(blob)) }), (e) => alive && setError(e));
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [recap, n]);

  async function send() {
    if (!pic) return;
    setState('busy');
    try {
      await api.sendYearPicture(pic.blob);
      haptic.ok();
      setState('sent');
      toast({ text: tr('Картинка в чате с ботом'), icon: 'check' });
    } catch (e) {
      haptic.fail();
      setState('idle');
      toast({ text: e instanceof Error ? e.message : tr('Не получилось') });
    }
  }
  useChrome({ back: nav.pop, main: pic ? { text: state === 'sent' ? tr('Отправлено') : tr('Прислать в чат с ботом'), onClick: () => void send(), disabled: state === 'sent', progress: state === 'busy' } : null });

  return (
    <main className="screen">
      <h1>{tr('Картинка года')}</h1>
      <p className="note">{tr('Бот пришлёт её файлом без сжатия: перешли друзьям или поставь в историю')}</p>
      {error ? <ErrorBox error={error} retry={() => setN((x) => x + 1)} /> : pic
        ? <img className="yr-pic" src={pic.url} alt={tr('Год по дням')} />
        : <div className="yr-pic skel" role="status" aria-label={tr('Рисуем')} />}
    </main>
  );
}
