import { useState, type ReactNode } from 'react';
import { BIO, cleanHandle, goodHandle } from '@domain/people.ts';
import { api, ApiError, type Social } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chip } from '../ui/Bits.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Restored } from '../ui/Restored.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Face, useAct } from './bits.tsx';

// Профиль открыт с первого входа. Здесь правят имя, закрывают и открывают обратно
export function OpenProfile() {
  const d = useLoad(() => api.people.me(), []);
  if (!d.data) return <Wait>{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />}</Wait>;
  if (d.data.muted) return <Wait><h1>{tr('Профиль закрыт')}</h1><p className="t16">{tr('Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка')}</p></Wait>;
  return <Form s={d.data} />;
}

function Wait({ children }: { children: ReactNode }) {
  useChrome({ back: useNav().pop });
  return <main className="screen">{children}</main>;
}

function Form({ s }: { s: Social }) {
  const nav = useNav();
  const toast = useToast();
  const { busy, act } = useAct();
  const [saving, setSaving] = useState(false);
  const d = useDraft('profile', JSON.stringify({ handle: s.handle ?? '', name: s.name, bio: s.bio ?? '', photo: s.showPhoto }));
  const { handle, name, bio, photo } = JSON.parse(d.text) as { handle: string; name: string; bio: string; photo: boolean };
  const form = useMiss();
  const set = (p: object) => (form.ok(), d.set(JSON.stringify({ handle, name, bio, photo, ...p })));
  const h = cleanHandle(handle);
  async function save() {
    if (!form.need('name', !!name.trim(), tr('Напиши, как тебя зовут'))) return;
    if (!form.need('handle', goodHandle(h), tr('Имя профиля: от 3 до 20 знаков, латиница, цифры и _, первая буква'))) return;
    setSaving(true);
    try {
      await api.people.save({ handle: h, name: name.trim(), bio: bio.trim(), showPhoto: photo, open: true });
      d.done();
      haptic.ok();
      toast({ text: s.open ? tr('Сохранено') : tr('Профиль открыт') });
      bump();
      nav.pop();
    } catch (e) {
      // имя занято или не подошло: говорим у самого поля
      if (e instanceof ApiError && e.code.startsWith('handle')) form.need('handle', false, e.message);
      else (haptic.fail(), toast({ bad: true, text: e instanceof Error ? e.message : tr('Не сохранилось') }));
      setSaving(false);
    }
  }
  useChrome({ back: nav.pop, main: { text: s.open ? tr('Сохранить профиль') : tr('Открыть профиль'), progress: saving, onClick: () => void save() } });
  return (
    <main className="screen">
      <h1>{s.open ? tr('Твой профиль') : tr('Открыть профиль')}</h1>
      <Restored on={d.restored} onReset={d.reset} />
      {!s.open && <p className="t16">{tr('Сейчас тебя не видит никто. Открой профиль, чтобы подписываться, ставить лайки и отвечать на рецензии.')}</p>}
      <div className="row" style={{ gap: 16 }}>
        <Face key={String(photo)} who={{ name: name || '?', photo: photo ? s.photo : null }} size={64} />
        <div className="col grow">
          <b className="t16 ell">{name || '…'}</b>
          <span className="note">@{h || '…'}</span>
        </div>
        {s.hasPhoto && <Chip on={photo} onClick={() => set({ photo: !photo })}>{tr('Показывать фото')}</Chip>}
      </div>
      <label className="col"><span className="note">{tr('Как тебя зовут')}</span>
        <input className="fld" value={name} maxLength={40} autoComplete="off" onChange={(e) => set({ name: e.target.value })} {...form.bind('name')} />
        <Miss of={form} at="name" />
      </label>
      <label className="col"><span className="note">{tr('Имя профиля для ссылки')}</span>
        <input className="fld" value={handle} maxLength={21} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="kubrick" onChange={(e) => set({ handle: e.target.value })} {...form.bind('handle')} />
        {form.miss?.at === 'handle' ? <Miss of={form} at="handle" /> : <span className="note">{tr('Латиница, цифры и _')}</span>}
      </label>
      <label className="col"><span className="note">{tr('Пара слов о себе')}</span>
        <textarea className="fld" rows={2} value={bio} maxLength={BIO} onChange={(e) => set({ bio: e.target.value })} />
      </label>
      <div className="card">
        <b>{tr('Что увидят другие')}</b>
        <p className="note">{tr('Просмотренные фильмы и прочитанные книги, даты, оценки, рецензии, любимые и списки, в том числе перенесённое из Letterboxd.')}</p>
        <b>{tr('Что не увидит никто')}</b>
        <p className="note">{tr('«Хочу посмотреть», недосмотренное, книги, которые ты читаешь сейчас, свои добавленные книги и всё с пометкой «Только я». Твой Telegram тоже не показываем.')}</p>
      </div>
      {s.open && <button className="btn" disabled={busy} onClick={() => void act(() => api.people.save({ open: false }), tr('Профиль закрыт, тебя больше не видно')).then((ok) => ok && nav.pop())}>{tr('Закрыть профиль')}</button>}
    </main>
  );
}
