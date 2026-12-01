// Темп чтения и сериалов: «успеешь к сроку» и прогноз года.
// Без вины: нейтральные формулировки, ничего красного.

const DAY = 86_400_000;

export interface ProgressEvent {
  date: Date;
  amount: number; // страницы или серии
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Медиана за дни, когда человек вообще читал, в окне последних N дней.
export function medianPace(events: readonly ProgressEvent[], today: Date, windowDays = 14): number | null {
  const from = today.getTime() - windowDays * DAY;
  const perDay = new Map<string, number>();
  for (const e of events) {
    if (e.date.getTime() < from || e.date.getTime() > today.getTime()) continue;
    perDay.set(dayKey(e.date), (perDay.get(dayKey(e.date)) ?? 0) + e.amount);
  }
  if (perDay.size < 3) return null; // меньше 3 отметок — без сравнения с темпом
  const v = [...perDay.values()].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export type DeadlinePlan =
  | { kind: 'past' }
  | { kind: 'need'; perDay: number }
  | { kind: 'on-track'; perDay: number; pace: number }
  | { kind: 'behind'; perDay: number; pace: number; finishDate: Date };

export function deadlinePlan(remaining: number, today: Date, deadline: Date, pace: number | null): DeadlinePlan {
  const days = Math.ceil((deadline.getTime() - today.getTime()) / DAY);
  if (days <= 0) return { kind: 'past' }; // срок прошёл — подсказка исчезает молча
  const perDay = Math.ceil(remaining / days);
  if (pace == null) return { kind: 'need', perDay };
  if (pace >= perDay) return { kind: 'on-track', perDay, pace };
  const finishDate = new Date(today.getTime() + Math.ceil(remaining / pace) * DAY);
  return { kind: 'behind', perDay, pace, finishDate };
}

export function deadlineText(p: DeadlinePlan, unit = 'стр.'): string | null {
  switch (p.kind) {
    case 'past':
      return null;
    case 'need':
      return `Нужно ${p.perDay} ${unit} в день`;
    case 'on-track':
      return 'Успеваешь в своём темпе';
    case 'behind':
      return `Нужно ${p.perDay} ${unit} в день, обычно ты читаешь ${Math.round(p.pace)}`;
  }
}

// Прогноз года: уже есть + темп за 90 дней × оставшиеся дни, диапазоном.
// Показываем с 1 марта или после 20 записей.
export function yearForecast(
  entryDatesThisYear: readonly Date[],
  today: Date,
): { low: number; high: number } | null {
  const done = entryDatesThisYear.length;
  if (today.getUTCMonth() < 2 && done < 20) return null;
  const end = Date.UTC(today.getUTCFullYear(), 11, 31, 23, 59, 59);
  const daysLeft = Math.max(0, Math.ceil((end - today.getTime()) / DAY));
  const from = today.getTime() - 90 * DAY;
  const recent = entryDatesThisYear.filter((d) => d.getTime() >= from && d.getTime() <= today.getTime()).length;
  const rate = recent / 90;
  const expected = done + rate * daysLeft;
  const spread = Math.max(2, Math.round(expected * 0.05));
  return { low: Math.max(done, Math.round(expected - spread)), high: Math.round(expected + spread) };
}
