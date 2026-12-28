import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { useLoad } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { closeApp, inTelegram } from '../tg.ts';
import { getTheme, setTheme, type Theme } from '../theme.ts';
import { Chips, LinkRow, Out } from '../ui/Bits.tsx';
import { useToast } from '../ui/Toast.tsx';
import { keepLang, lang, LANGS, tr, type Lang } from '../i18n.ts';

const THEMES: (readonly [Theme, string])[] = [['auto', inTelegram ? tr('Как в Telegram') : tr('Как в системе')], ['light', tr('Светлая')], ['dark', tr('Тёмная')]];
const TMDB_LOGO = 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg';

// Профиль для других, сообщения бота и заблокированные
function Others() {
  const nav = useNav();
  const { busy, act } = useAct();
  const d = useLoad(async () => ({ me: await api.people.me(), blocked: (await api.people.blocked()).items }), []);
  if (!d.data) return null;
  const { me, blocked } = d.data;
  return (
    <>
      <div className="note" style={{ marginTop: 8, marginBottom: -4 }}>{tr('Люди')}</div>
      <div className="list">
        <LinkRow icon="profile" text={tr('Открытый профиль')} note={me.open ? `@${me.handle}` : tr('Закрыт, тебя не видит никто')} onClick={() => nav.push({ name: 'open' })} />
        {me.open && (
          <button role="switch" aria-checked={me.notify} disabled={busy} onClick={() => void act(() => api.people.save({ notify: !me.notify }))}>
            <Icon name="bell" />
            <span className="grow"><span className="t16" style={{ display: 'block' }}>{tr('Сообщения от бота')}</span><span className="note">{tr('О подписках и ответах')}</span></span>
            <span className="m">{me.notify ? tr('Да') : tr('Нет')}</span>
          </button>
        )}
        {blocked.map((b) => (
          <div key={b.handle}>
            <Icon name="lock" />
            <span className="grow"><span className="t16" style={{ display: 'block' }}>{b.name}</span><span className="note">{tr('В блокировке')}</span></span>
            <button className="btn small" disabled={busy} onClick={() => void act(() => api.people.unblock(b.handle))}>{tr('Разблокировать')}</button>
          </div>
        ))}
      </div>
    </>
  );
}

export function Settings() {
  const nav = useNav();
  const toast = useToast();
  useChrome({ back: nav.pop });
  const [theme, set] = useState(getTheme);
  const [erasing, setErasing] = useState(false);
  const [asked, setAsked] = useState(false);

  async function setLang(l: Lang) {
    if (l === lang) return;
    try {
      await api.setLang(l);
    } catch (e) {
      return toast({ text: e instanceof Error ? e.message : tr('Не получилось') });
    }
    if (keepLang(l)) location.reload();
  }

  async function exportData() {
    if (asked) return;
    setAsked(true);
    try {
      await api.exportData();
      toast({ text: tr('Собираем файл. Он придёт сообщением от бота') });
    } catch (e) {
      setAsked(false);
      toast({ text: e instanceof Error ? e.message : tr('Не получилось') });
    }
  }

  async function erase() {
    try {
      await api.deleteMe();
      closeApp();
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : tr('Не получилось') });
    }
  }

  return (
    <main className="screen">
      <h1>{tr('Настройки')}</h1>
      <div className="note" style={{ marginBottom: -12 }}>{tr('Язык')}</div>
      <Chips label={tr('Язык')} wrap value={lang} options={LANGS} onChange={(l) => void setLang(l)} />
      <div className="note" style={{ marginBottom: -12 }}>{tr('Тема')}</div>
      <Chips label={tr('Тема')} wrap value={theme} options={THEMES} onChange={(t) => (setTheme(t), set(t))} />
      {!api.demo && <Others />}
      <div className="note" style={{ marginTop: 8, marginBottom: -4 }}>{tr('Данные')}</div>
      <div className="list">
        <LinkRow icon="upload" text={tr('Перенести из Letterboxd')} note={tr('Файл ZIP из настроек Letterboxd')} onClick={() => nav.push({ name: 'import' })} />
        <LinkRow icon="download" text={tr('Скачать мои данные')} note={tr('Придут файлом в бот')} onClick={() => void exportData()} />
        <LinkRow icon="trash" text={tr('Удалить мои данные')} onClick={() => setErasing(true)} />
      </div>
      {erasing && (
        <div className="card" role="alert">
          <p>{tr('Дневник, оценки и списки сразу скроются, а через 30 дней сотрутся совсем. Если открыть Кинокубрик раньше, всё вернётся.')}</p>
          <div className="btns">
            <button className="btn btn-main" onClick={() => void erase()}>{tr('Удалить')}</button>
            <button className="btn" onClick={() => setErasing(false)}>{tr('Оставить')}</button>
          </div>
        </div>
      )}
      <div className="note" style={{ marginTop: 8, marginBottom: -4 }}>{tr('О данных')}</div>
      <div className="card">
        <img src={TMDB_LOGO} alt="TMDB" width={120} />
        <p className="note">{tr('Постеры, режиссёры и длительность из The Movie Database.')}</p>
        {/* точная фраза из условий TMDB, не переводить */}
        <p className="note" lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        <p className="note">{tr('Книги и обложки:')}{' '}<Out href="https://books.google.com">Google Books</Out>, <Out href="https://openlibrary.org">Open Library</Out>, <Out href="https://fantlab.ru">FantLab</Out>.</p>
      </div>
    </main>
  );
}
