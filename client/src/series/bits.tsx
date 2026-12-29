import { useState } from 'react';
import { api, type EpisodeLite, type MarkEpisodes, type SeriesDay, type SeriesStatus } from '../api/index.ts';
import { dayLabel, eps, num, plural, span, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { useToast } from '../ui/Toast.tsx';
import { undoWith } from '../ui/undo.ts';

export const STATUS: [SeriesStatus, string][] = [
  ['in_progress', tr('Смотрю')], ['waiting', tr('Жду новые серии')], ['want', tr('Хочу посмотреть')],
  ['paused', tr('На паузе')], ['done', tr('Досмотрел')], ['dropped', tr('Бросил')],
];
export const statusName = (s: SeriesStatus) => STATUS.find(([v]) => v === s)![1];

type Ep = Pick<EpisodeLite, 'season' | 'number'> & { title?: string | null };
export const epCode = (e: Ep) => tr('{0} сезон, {1} серия', e.season, e.number);
// «Серия 5» вместо названия TMDB пишет сам, второй раз её не повторяем
const named = (e: Pick<Ep, 'number' | 'title'>) => (e.title && !/^(серия|эпизод|episode|\d+-qism)\s*\d+$/i.test(e.title.trim()) ? e.title : null);
export const epTitle = (e: Pick<Ep, 'number' | 'title'>) => named(e) ?? tr('Серия {0}', e.number);
export const epName = (e: Ep) => [epCode(e), named(e)].filter(Boolean).join(' · ');

export const leftText = (l: { episodes: number; minutes: number | null }) => (l.episodes ? [tr('осталось: {0}', eps(l.episodes)), l.minutes && span(l.minutes > 300 ? Math.round(l.minutes / 60) * 60 : l.minutes)].filter(Boolean).join(', ') : '');

// Одна серия, несколько подряд в одном сезоне или через сезоны
export function ofEpisodes({ n, first: [s, a], last: [t, b] }: Pick<SeriesDay, 'n' | 'first' | 'last'>) {
  if (n === 1) return epCode({ season: s, number: a });
  if (s === t && b - a + 1 === n) return tr('{0} сезон, серии {1}–{2}', s, a, b);
  return s === t ? tr('{0} сезон, {1}', s, eps(n)) : eps(n);
}

// Когда выйдет: ближайшее словами, дальше датой
export function soonText(date: string) {
  const days = Math.round((Date.parse(date) - Date.parse(today())) / 864e5);
  if (days <= 0) return tr('сегодня');
  if (days === 1) return tr('завтра');
  return days < 15 ? tr('{0}, через {1}', dayLabel(date), `${num(days)} ${plural(days, 'день', 'дня', 'дней')}`) : dayLabel(date);
}

// Отметить можно в одно нажатие с любого экрана. Сервер отвечает тем, что вернёт всё как было
export function useMark() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function put(id: string, m: MarkEpisodes, done: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const { undo } = await api.series.mark(id, m);
      haptic.select();
      toast({ text: done, action: undoWith(toast, () => api.series.mark(id, undo)) });
      bump();
      return true;
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error && e.message ? e.message : tr('Не получилось отметить') });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const mark = (id: string, title: string, e: Ep & { id: string }) => put(id, { mark: [{ id: e.id, on: today() }] }, tr('{0}: {1}', title, epCode(e)));
  return { busy, put, mark };
}
