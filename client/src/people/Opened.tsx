import { useState } from 'react';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';

// Профиль открывается сам. Говорим об этом, пока человек не ответит: он мог вести дневник, когда его не видел никто
const KEY = 'kk.opened';
let telling = false;
export const opened = {
  tell() {
    try {
      telling = localStorage.getItem(KEY) !== 'seen';
    } catch {
      telling = true;
    }
  },
  seen() {
    telling = false;
    try {
      localStorage.setItem(KEY, 'seen');
    } catch {
      // без хранилища скажем ещё раз в следующий вход
    }
  },
};

export function OpenedCard() {
  const nav = useNav();
  const [on, setOn] = useState(telling);
  if (!on) return null;
  const done = () => (opened.seen(), setOn(false));
  return (
    <div className="card">
      <h2>{tr('Твой профиль открыт')}</h2>
      <p className="note">{tr('Другие видят, что ты посмотрел, оценки, рецензии и списки. Имя можно поменять, а профиль закрыть в любой момент.')}</p>
      <div className="btns">
        <button className="btn btn-main" onClick={done}>{tr('Понятно')}</button>
        <button className="btn" onClick={() => (done(), nav.push({ name: 'open' }))}>{tr('Настроить')}</button>
      </div>
    </div>
  );
}
