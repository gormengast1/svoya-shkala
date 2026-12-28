import { useEffect, useState } from 'react';
import { BIO, cleanHandle, goodHandle } from '@domain/people.ts';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Chip } from '../ui/Bits.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { Face, useAct } from './bits.tsx';

// Открыть профиль: до этого человека не видит никто. Здесь же потом правят имя и закрывают обратно
export function OpenProfile() {
  const nav = useNav();
  const { busy, act } = useAct();
  const d = useLoad(() => api.people.me(), []);
  const s = d.data;
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!s || ready) return; // перечитали после сохранения: начатую правку не затираем
    setHandle(s.handle ?? '');
    setName(s.name);
    setBio(s.bio ?? '');
    setPhoto(s.showPhoto);
    setReady(true);
  }, [s, ready]);
  const h = cleanHandle(handle);
  const good = goodHandle(h) && !!name.trim();
  const save = () => act(() => api.people.save({ handle: h, name: name.trim(), bio: bio.trim(), showPhoto: photo, open: true }), s?.open ? tr('Сохранено') : tr('Профиль открыт'));
  useChrome({
    back: nav.pop,
    main: s && !s.muted ? { text: s.open ? tr('Сохранить') : tr('Открыть профиль'), disabled: !good, progress: busy, onClick: () => void save().then((ok) => ok && nav.pop()) } : null,
  });
  if (!s || !ready) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />}</main>;
  if (s.muted) return <main className="screen"><h1>{tr('Профиль закрыт')}</h1><p className="t16">{tr('Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка')}</p></main>;
  return (
    <main className="screen">
      <h1>{s.open ? tr('Твой профиль') : tr('Открыть профиль')}</h1>
      {!s.open && <p className="t16">{tr('Сейчас тебя не видит никто. Открой профиль, чтобы подписываться, ставить лайки и отвечать на рецензии.')}</p>}
      <div className="row" style={{ gap: 16 }}>
        <Face key={String(photo)} who={{ name: name || '?', photo: photo ? s.photo : null }} size={64} />
        <div className="col grow">
          <b className="t16 ell">{name || '…'}</b>
          <span className="note">@{h || '…'}</span>
        </div>
        {s.hasPhoto && <Chip on={photo} onClick={() => setPhoto(!photo)}>{tr('Моё фото')}</Chip>}
      </div>
      <label className="col"><span className="note">{tr('Как тебя зовут')}</span>
        <input className="fld" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="col"><span className="note">{tr('Имя профиля для ссылки')}</span>
        <input className="fld" value={handle} maxLength={21} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="kubrick" aria-describedby="handle-rule" onChange={(e) => setHandle(e.target.value)} />
        <span className="note" id="handle-rule">{h && !goodHandle(h) ? tr('Имя профиля: от 3 до 20 знаков, латиница, цифры и _, первая буква') : tr('Латиница, цифры и _')}</span>
      </label>
      <label className="col"><span className="note">{tr('Пара слов о себе')}</span>
        <textarea className="fld" rows={2} value={bio} maxLength={BIO} onChange={(e) => setBio(e.target.value)} />
      </label>
      <div className="card">
        <b>{tr('Что увидят другие')}</b>
        <p className="note">{tr('Просмотренные фильмы и прочитанные книги, даты, оценки, рецензии и любимые, в том числе перенесённые из Letterboxd.')}</p>
        <b>{tr('Что не увидит никто')}</b>
        <p className="note">{tr('«Хочу посмотреть», недосмотренное, книги, которые ты читаешь сейчас, свои добавленные книги и записи с пометкой «Только я». Твой Telegram тоже не показываем.')}</p>
      </div>
      {s.open && <button className="btn" disabled={busy} onClick={() => void act(() => api.people.save({ open: false }), tr('Профиль закрыт, тебя больше не видно')).then((ok) => ok && nav.pop())}>{tr('Закрыть профиль')}</button>}
    </main>
  );
}
