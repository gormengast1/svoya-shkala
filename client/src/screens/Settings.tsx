import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { closeApp, inTelegram } from '../tg.ts';
import { getTheme, setTheme, type Theme } from '../theme.ts';
import { Chips, LinkRow, Out } from '../ui/Bits.tsx';
import { useToast } from '../ui/Toast.tsx';

const THEMES: (readonly [Theme, string])[] = [['auto', inTelegram ? 'Как в Telegram' : 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']];
const TMDB_LOGO = 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg';

export function Settings() {
  const nav = useNav();
  const toast = useToast();
  useChrome({ back: nav.pop });
  const [theme, set] = useState(getTheme);
  const [erasing, setErasing] = useState(false);
  const [asked, setAsked] = useState(false);

  async function exportData() {
    if (asked) return;
    setAsked(true);
    try {
      await api.exportData();
      toast({ text: 'Собираем файл. Он придёт сообщением от бота' });
    } catch (e) {
      setAsked(false);
      toast({ text: e instanceof Error ? e.message : 'Не получилось' });
    }
  }

  async function erase() {
    try {
      await api.deleteMe();
      closeApp();
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Не получилось' });
    }
  }

  return (
    <main className="screen">
      <h1>Настройки</h1>
      <div className="note" style={{ marginBottom: -12 }}>Тема</div>
      <Chips label="Тема" wrap value={theme} options={THEMES} onChange={(t) => (setTheme(t), set(t))} />
      <div className="note" style={{ marginTop: 8, marginBottom: -4 }}>Данные</div>
      <div className="list">
        <LinkRow icon="upload" text="Перенести из Letterboxd" note="Файл ZIP из настроек Letterboxd" onClick={() => nav.push({ name: 'import' })} />
        <LinkRow icon="download" text="Скачать мои данные" note="Придут файлом в бот" onClick={() => void exportData()} />
        <LinkRow icon="trash" text="Удалить мои данные" onClick={() => setErasing(true)} />
      </div>
      {erasing && (
        <div className="card" role="alert">
          <p>Дневник, оценки и списки сразу скроются, а через 30 дней сотрутся совсем. Если открыть Кинокубрик раньше, всё вернётся.</p>
          <div className="btns">
            <button className="btn btn-main" onClick={() => void erase()}>Удалить</button>
            <button className="btn" onClick={() => setErasing(false)}>Оставить</button>
          </div>
        </div>
      )}
      <div className="note" style={{ marginTop: 8, marginBottom: -4 }}>О данных</div>
      <div className="card">
        <img src={TMDB_LOGO} alt="TMDB" width={120} />
        <p className="note">Постеры, режиссёры и длительность из The Movie Database.</p>
        {/* точная фраза из условий TMDB, не переводить */}
        <p className="note" lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        <p className="note">Книги и обложки: <Out href="https://books.google.com">Google Books</Out>, <Out href="https://openlibrary.org">Open Library</Out>, <Out href="https://fantlab.ru">FantLab</Out>.</p>
      </div>
    </main>
  );
}
