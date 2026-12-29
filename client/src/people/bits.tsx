import { useState } from 'react';
import { api, ApiError, type Card, type Listed, type ReportOf, type Reason, type Who } from '../api/index.ts';
import { dayLabel, films, isoDate, num } from '../format.ts';
import { tr } from '../i18n.ts';
import { cardOf, useNav } from '../nav.tsx';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { authorOf, Poster } from '../ui/Poster.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import { useToast } from '../ui/Toast.tsx';
import { undoGone, undoWith } from '../ui/undo.ts';

export const when = (at: string) => dayLabel(isoDate(new Date(at)));

// Фото из Telegram, если человек его показывает, иначе первая буква
export function Face({ who, size = 40 }: { who: Pick<Who, 'name' | 'photo'>; size?: number }) {
  const [bad, setBad] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.42 };
  return who.photo && !bad
    ? <img className="avatar" style={style} src={who.photo} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} />
    : <span className="avatar" style={style} aria-hidden="true">{[...who.name][0]}</span>;
}

// Подписка, лайк, ответ. Свой профиль закрыт: ведём открыть его, а не показываем отказ
export function useAct() {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // удалили — «Вернуть» в тосте появится само; для остального back говорит, как вернуть
  async function act(fn: () => Promise<unknown>, done?: string, back?: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const r = await fn();
      haptic.select();
      if (done) toast({ text: done, action: back ? undoWith(toast, back) : undoGone(toast, r) });
      bump();
      return true;
    } catch (e) {
      haptic.fail();
      if (e instanceof ApiError && e.code === 'not-open') nav.push({ name: 'open' });
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, act };
}

// main — главное действие экрана; в списке людей чёрных кнопок не ставим, их было бы по одной в строке
export function FollowButton({ who, follow, back = false, main = false }: { who: Who; follow: boolean; back?: boolean; main?: boolean }) {
  const { busy, act } = useAct();
  return (
    <button className={`btn small${main && !follow ? ' btn-main' : ''}`} disabled={busy} aria-pressed={follow} aria-label={follow ? tr('Отписаться: {0}', who.name) : tr('Подписаться: {0}', who.name)} onClick={() => void act(() => api.people.follow(who.handle, !follow))}>
      {follow ? tr('В подписках') : back ? tr('В ответ') : tr('Подписаться')}
    </button>
  );
}

export function PersonRow({ p }: { p: Listed }) {
  const nav = useNav();
  return (
    <div className="wrap">
      <button className="row grow" style={{ minHeight: 44 }} onClick={() => nav.push({ name: 'person', handle: p.handle })}>
        <Face who={p} />
        <span className="col grow" style={{ gap: 0 }}>
          <b className="t16">{p.name}</b>
          <span className="note">{p.common ? tr('общих: {0}', films(p.common)) : films(p.films)}</span>
        </span>
      </button>
      {!p.mine && <FollowButton who={p} follow={p.follow} />}
    </div>
  );
}

// Запись человека: в ленте, на карточке фильма, в чужом дневнике
export function CardItem({ c, film = true, person = true }: { c: Card; film?: boolean; person?: boolean }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const [more, setMore] = useState(false);
  const r = c.review;
  return (
    <article className="card">
      {person && (
        <button className="row" style={{ minHeight: 44, margin: '-4px 0' }} onClick={() => nav.push({ name: 'person', handle: c.who.handle })}>
          <Face who={c.who} size={32} />
          <b className="grow ell">{c.who.name}</b>
          <span className="note">{when(c.at)}</span>
        </button>
      )}
      {film ? (
        <button className="row" style={{ alignItems: 'flex-start' }} onClick={() => nav.push(cardOf(c, c.workId))}>
          <Poster title={c.title} path={c.poster} author={authorOf(c)} w={56} />
          <span className="grow col">
            <b className="t16">{c.title}</b>
            <span className="note">{[c.year, c.watchedOn && dayLabel(c.watchedOn)].filter(Boolean).join(' · ')}</span>
            <Marks rating={c.rating} liked={c.liked} rewatch={c.rewatch} />
          </span>
        </button>
      ) : <Marks rating={c.rating} liked={c.liked} rewatch={c.rewatch} />}
      {r && <ReviewText body={r.body} spoiler={r.spoiler} />}
      {r?.removed && <p className="note">{tr('Рецензия скрыта из-за жалоб, видишь её только ты')}</p>}
      {r && (
        <div className="row react">
          <button disabled={busy} aria-pressed={r.liked} aria-label={tr('Нравится рецензия, всего {0}', num(r.likes))} onClick={() => void act(() => api.people.like(r.id, !r.liked))}>
            <Icon name="like" size={20} fill={r.liked} />{r.likes > 0 && num(r.likes)}
          </button>
          <button aria-label={tr('Ответы: {0}', num(r.comments))} onClick={() => nav.push({ name: 'review', id: r.id })}>
            <Icon name="comment" size={20} />{r.comments > 0 ? num(r.comments) : tr('Ответить')}
          </button>
          <span className="grow" />
          {!c.mine && <button aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" size={20} /></button>}
        </div>
      )}
      {more && r && <Moderate what={{ type: 'review', id: r.id }} who={c.who} onClose={() => setMore(false)} />}
    </article>
  );
}

const REASONS: [Reason, string][] = [['spoiler', tr('Спойлер без пометки')], ['rude', tr('Оскорбления')], ['spam', tr('Реклама или спам')], ['other', tr('Другое')]];

// Пожаловаться или заблокировать
export function Moderate({ what, who, onClose, onBlocked }: { what: ReportOf; who: Who; onClose: () => void; onBlocked?: () => void }) {
  const { act } = useAct();
  const [step, setStep] = useState<'menu' | 'why' | 'block'>('menu');
  if (step === 'why') {
    return <Actions title={tr('Что не так?')} onClose={onClose} items={REASONS.filter(([k]) => k !== 'spoiler' || what.type === 'review' || what.type === 'comment').map(([k, text]) => ({ text, onClick: () => void act(() => api.people.report(what, k), tr('Спасибо, посмотрим')).then(onClose) }))} />;
  }
  if (step === 'block') {
    return (
      <Actions title={tr('Заблокировать: {0}?', who.name)} onClose={onClose} items={[
        { text: tr('Заблокировать'), icon: 'lock', onClick: () => void act(() => api.people.block(who.handle), tr('Вы больше не видите друг друга')).then((ok) => (onClose(), ok && onBlocked?.())) },
        { text: tr('Не надо'), icon: 'close', onClick: onClose },
      ]}>
        <p className="note">{tr('Вы не будете видеть профили, рецензии и ответы друг друга. Снять блокировку можно в настройках.')}</p>
      </Actions>
    );
  }
  return <Actions title={who.name} onClose={onClose} items={[{ text: tr('Пожаловаться'), icon: 'more', onClick: () => setStep('why') }, { text: tr('Заблокировать'), icon: 'lock', onClick: () => setStep('block') }]} />;
}
