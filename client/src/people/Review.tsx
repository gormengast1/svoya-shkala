import { useState } from 'react';
import { COMMENT } from '@domain/people.ts';
import { api, type Comment } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Actions } from '../ui/Actions.tsx';
import { Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { CardItem, Face, Moderate, useAct, when } from './bits.tsx';

// Рецензия и ответы на неё
export function Review({ id }: { id: string }) {
  const nav = useNav();
  const d = useLoad(() => api.people.review(id), [id]);
  const { busy, act } = useAct();
  const answer = useDraft(`reply.${id}`);
  const { text, set: setText } = answer;
  const [picked, setPicked] = useState<Comment | null>(null);
  useChrome({
    back: nav.pop,
    main: text.trim() ? { text: tr('Отправить ответ'), progress: busy, onClick: () => void act(() => api.people.comment(id, text.trim())).then((ok) => ok && setText('')) } : null,
  });
  if (!d.data) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />}</main>;
  const { card, comments } = d.data;
  return (
    <main className="screen">
      <h1>{tr('Рецензия')}</h1>
      <CardItem c={card} />
      {comments.length > 0 && <Sec title={tr('Ответы')} />}
      {comments.length > 0 && (
        <div className="list">
          {comments.map((c) => (
            <div key={c.id} style={{ alignItems: 'flex-start' }}>
              <button style={{ minHeight: 44 }} aria-label={c.who.name} onClick={() => nav.push({ name: 'person', handle: c.who.handle })}><Face who={c.who} /></button>
              <span className="col grow">
                <span className="row" style={{ gap: 8 }}><b>{c.who.name}</b><span className="note">{when(c.at)}</span></span>
                <span className="text">{c.body}</span>
              </span>
              <button className="ib edge" aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setPicked(c)}><Icon name="more" size={20} /></button>
            </div>
          ))}
        </div>
      )}
      <textarea className="fld" rows={3} placeholder={tr('Твой ответ')} aria-label={tr('Твой ответ')} value={text} maxLength={COMMENT} onChange={(e) => setText(e.target.value)} />
      {picked && (picked.mine || card.mine ? (
        <Actions title={picked.who.name} onClose={() => setPicked(null)} items={[{ text: tr('Удалить ответ'), icon: 'trash', onClick: () => void act(() => api.people.dropComment(picked.id), tr('Ответ удалён')).then(() => setPicked(null)) }]} />
      ) : <Moderate what={{ type: 'comment', id: picked.id }} who={picked.who} onClose={() => setPicked(null)} />)}
    </main>
  );
}
