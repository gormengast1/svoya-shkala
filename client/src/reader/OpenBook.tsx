import { useContext, useEffect, useState } from 'react';
import { MeCtx, useNav } from '../nav.tsx';
import { useTick } from '../store.ts';
import { tr } from '../i18n.ts';
import { getPlace, hasFile } from './storage.ts';

// Выбор файла: системное окно открывается только от нажатия на сам <input>. Список типов не
// ограничиваем: Android не знает .fb2 и прятал бы такие файлы.
export function FileInput({ label, onPick }: { label: string; onPick: (f: File) => void }) {
  return (
    <input
      type="file"
      className="over"
      aria-label={label}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = ''; // тот же файл можно выбрать ещё раз
        if (f) onPick(f);
      }}
    />
  );
}

export function PickFile({ text, main = false, onPick }: { text: string; main?: boolean; onPick: (f: File) => void }) {
  return (
    <label className={`btn pick${main ? ' btn-main' : ''}`}>
      {text}
      <FileInput label={text} onPick={onPick} />
    </label>
  );
}

export const percent = (fraction: number) => Math.min(100, Math.round(fraction * 100));

// Строка «Открыть книгу»: на карточке книги и в «Читаю сейчас»
export function OpenBook({ id }: { id: string }) {
  const me = useContext(MeCtx);
  const nav = useNav();
  const tick = useTick();
  const [at, setAt] = useState<{ file: boolean; fraction: number | null } | null>(null);
  const uid = me?.reader ? me.id : null;

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    Promise.all([hasFile(uid, id), getPlace(uid, id)]).then(
      ([file, place]) => alive && setAt({ file, fraction: place?.fraction ?? null }),
      () => alive && setAt({ file: false, fraction: null }), // хранилище закрыто: книгу можно выбрать заново
    );
    return () => {
      alive = false;
    };
  }, [uid, id, tick]);

  if (!uid) return null;
  // место под кнопку держим сразу, чтобы экран не прыгал
  if (!at) return <section className="col" style={{ gap: 8 }} aria-hidden="true"><button className="btn" disabled>{tr('Открыть книгу')}</button><p className="note">&nbsp;</p></section>;
  return (
    <section className="col" style={{ gap: 8 }}>
      {at.file
        ? <button className="btn" onClick={() => nav.push({ name: 'reader', id })}>{tr('Открыть книгу')}</button>
        : <PickFile text={tr('Открыть книгу')} onPick={(file) => nav.push({ name: 'reader', id, file })} />}
      <p className="note center">
        {at.fraction == null
          ? !at.file && tr('Подойдут EPUB и FB2. Книгу из чата сначала сохрани на устройство')
          : at.file
            ? tr('Ты на {0}%', percent(at.fraction))
            : tr('Файла больше нет в телефоне. Место сохранено: {0}%', percent(at.fraction))}
      </p>
    </section>
  );
}
