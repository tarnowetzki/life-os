import type { Goal, StepDay } from '../../core/steps';
import { addDays, monthName, shortDay, toDate, type Day } from '../../core/dates';

/** What someone starts with before choosing a goal. */
export const FIRST_GOAL = 6000;
export const XP_PER_DAY = 10;

/** The goal that counted on a day, so that changing it leaves earlier days alone. */
export const goalOn = (goals: Goal[], day: Day): number =>
  goals.filter((g) => g.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.steps ?? FIRST_GOAL;

export const reached = (s: StepDay, goals: Goal[]) => s.steps >= goalOn(goals, s.day);

export const xp = (steps: StepDay[], goals: Goal[], now: Day) =>
  steps.filter((s) => s.day <= now && reached(s, goals)).length * XP_PER_DAY;

/** Steps a day over the last seven full days. Days without a number don't count. */
export function weekAverage(steps: StepDay[], now: Day): number | null {
  const week = steps.filter((s) => s.day < now && s.day >= addDays(now, -7));
  return week.length ? Math.round(week.reduce((n, s) => n + s.steps, 0) / week.length) : null;
}

export interface Column {
  key: string;
  label: string;
  text: string;
  value: number | null;
  bright: boolean;
  now: boolean;
}
const n = (v: number) => v.toLocaleString('en-GB');

/** One bar a day, or for a year one a month with its average day. */
export function columns(steps: StepDay[], goals: Goal[], now: Day, range: 'week' | 'month' | 'year'): Column[] {
  if (range === 'year') {
    const [y, m] = now.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const month = new Date(y, m - 12 + i, 1, 12);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      // Today is not over yet, so it would pull the average down.
      const days = steps.filter((s) => s.day.startsWith(key) && s.day < now);
      const value = days.length ? Math.round(days.reduce((t, s) => t + s.steps, 0) / days.length) : null;
      const name = month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      return { key, label: monthName(`${key}-01`), value, now: i === 11, bright: value !== null && value >= goalOn(goals, days.at(-1)!.day), text: `${name}: ${value === null ? 'no steps yet' : `${n(value)} a day`}` };
    });
  }
  const length = range === 'week' ? 7 : 30;
  const by = new Map(steps.map((s) => [s.day, s]));
  return Array.from({ length }, (_, i) => {
    const day = addDays(now, i - length + 1);
    const s = by.get(day);
    const label = day === now ? 'Today' : range === 'week' ? toDate(day).toLocaleDateString('en-GB', { weekday: 'short' }) : (length - 1 - i) % 7 === 0 ? shortDay(day) : '';
    return { key: day, label, value: s?.steps ?? null, now: day === now, bright: !!s && reached(s, goals), text: `${shortDay(day)}: ${s ? `${n(s.steps)} steps, ${n(s.kcal)} kcal` : 'no steps'}` };
  });
}

/** How many days in the chart reached the goal. Today only counts once it has. */
export function reachedIn(steps: StepDay[], goals: Goal[], now: Day, days: number) {
  const inside = steps.filter((s) => s.day <= now && s.day > addDays(now, -days) && (s.day < now || reached(s, goals)));
  return { reached: inside.filter((s) => reached(s, goals)).length, of: inside.length };
}
