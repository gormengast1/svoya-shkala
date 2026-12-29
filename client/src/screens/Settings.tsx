import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { useLoad } from '../store.ts';
import type { IconName } from '../icons-data.ts';
import { Icon } from '../ui/Icon.tsx';
import { closeApp, inTelegram } from '../tg.ts';
import { getRead, getTheme, setRead, setTheme, type Read, type Theme } from '../theme.ts';
import { Chips, LinkRow, Out } from '../ui/Bits.tsx';
import { useToast } from '../ui/Toast.tsx';
import { keepLang, lang, LANGS, tr, type Lang } from '../i18n.ts';

const THEMES: (readonly [Theme, string])[] = [['auto', inTelegram ? tr('Как в Telegram') : tr('Как в системе')], ['light', tr('Светлая')], ['dark', tr('Тёмная')], ['black', tr('Чёрная')]];
const READS: (readonly [Read, string])[] = [['1', tr('Обычный')], ['1.25', tr('Крупный')], ['1.5', tr('Самый крупный')]];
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
      <h2 className="lbl">{tr('Люди')}</h2>
      <div className="list">
        <LinkRow icon="profile" text={tr('Как меня видят')} note={me.open ? `@${me.handle}` : tr('Закрыт, тебя не видит никто')} onClick={() => nav.push({ name: 'open' })} />
        {blocked.map((b) => (
          <div key={b.handle}>
            <Icon name="lock" />
            <span className="grow"><span className="t16" style={{ display: 'block' }}>{b.name}</span><span className="note">{tr('В блокировке')}</span></span>
            <button className="btn small" disabled={busy} onClick={() => void act(() => api.people.unblock(b.handle))}>{tr('Разблокировать')}</button>
          </div>
        ))}
      </div>
      <h2 className="lbl">{tr('Сообщения от бота')}</h2>
      <div className="list">
        {me.open && <Switch icon="bell" text={tr('Подписки и ответы')} on={me.notify} busy={busy} flip={() => void act(() => api.people.save({ notify: !me.notify }))} />}
        <Switch icon="film" text={tr('Ходы в «Склейке»')} note={me.dating ? tr('И взаимный интерес в знакомствах') : undefined} on={me.people} busy={busy} flip={() => void act(() => api.people.save({ people: !me.people }))} />
        <Switch icon="ticket" text={tr('Показы и клубы')} note={tr('Напоминания о показе и голосования. Об отмене напишем всегда')} on={me.events} busy={busy} flip={() => void act(() => api.people.save({ events: !me.events }))} />
        <Switch icon="chart" text={tr('Сводка и напоминания')} note={tr('Итог месяца и книга, которую давно не отмечали')} on={me.remind} busy={busy} flip={() => void act(() => api.people.save({ remind: !me.remind }))} />
      </div>
    </>
  );
}

function Switch({ icon, text, note, on, busy, flip }: { icon: IconName; text: string; note?: string; on: boolean; busy: boolean; flip: () => void }) {
  return (
    <button role="switch" aria-checked={on} disabled={busy} onClick={flip}>
      <Icon name={icon} />
      <span className="grow"><span className="t16" style={{ display: 'block' }}>{text}</span>{note && <span className="note">{note}</span>}</span>
      <span className="m">{on ? tr('Да') : tr('Нет')}</span>
    </button>
  );
}

export function Settings() {
  const nav = useNav();
  const toast = useToast();
  useChrome({ back: nav.pop });
  const [theme, set] = useState(getTheme);
  const [read, putRead] = useState(getRead);
  const [erasing, setErasing] = useState(false);
  const [going, setGoing] = useState(false);
  const [asked, setAsked] = useState(false);

  async function setLang(l: Lang) {
    if (l === lang) return;
    try {
      await api.setLang(l);
    } catch (e) {
      return toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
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
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    }
  }

  async function erase() {
    setGoing(true);
    try {
      await api.deleteMe();
      closeApp();
    } catch (e) {
      setGoing(false);
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    }
  }

  return (
    <main className="screen">
      <h1>{tr('Настройки')}</h1>
      <h2 className="lbl">{tr('Язык')}</h2>
      <Chips label={tr('Язык')} wrap value={lang} options={LANGS} onChange={(l) => void setLang(l)} />
      <h2 className="lbl">{tr('Тема')}</h2>
      <Chips label={tr('Тема')} wrap value={theme} options={THEMES} onChange={(t) => (setTheme(t), set(t))} />
      <h2 className="lbl">{tr('Текст рецензий и цитат')}</h2>
      <Chips label={tr('Текст рецензий и цитат')} wrap value={read} options={READS} onChange={(r) => (setRead(r), putRead(r))} />
      <p className="text">{tr('Так будут выглядеть рецензии, ответы и цитаты')}</p>
      {!api.demo && <Others />}
      <h2 className="lbl">{tr('Данные')}</h2>
      <div className="list">
        <LinkRow icon="upload" text={tr('Перенести из Letterboxd')} note={tr('Файл ZIP из настроек Letterboxd')} onClick={() => nav.push({ name: 'import' })} />
        <LinkRow icon="download" text={tr('Скачать мои данные')} note={tr('Придут файлом в бот')} onClick={() => void exportData()} />
        {!api.demo && <LinkRow icon="rewatch" text={tr('Недавно удалённое')} note={tr('Можно вернуть 30 дней')} onClick={() => nav.push({ name: 'trash' })} />}
        <LinkRow icon="trash" text={tr('Удалить мои данные')} onClick={() => setErasing(true)} />
      </div>
      {erasing && (
        <div className="card" role="alert">
          <p>{tr('Дневник, оценки и списки сразу скроются, а через 30 дней сотрутся совсем. Если открыть Кинокубрик раньше, всё вернётся.')}</p>
          <div className="btns">
            <button className="btn btn-main" disabled={going} aria-busy={going} onClick={() => void erase()}>{going ? tr('Удаляем…') : tr('Удалить мои данные')}</button>
            <button className="btn" onClick={() => setErasing(false)}>{tr('Оставить')}</button>
          </div>
        </div>
      )}
      <h2 className="lbl">{tr('О данных')}</h2>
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
