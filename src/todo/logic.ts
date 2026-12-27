import { addDays, daysBetween, shortDay, toDate, toDay, weekStart, type Day } from '../core/dates';

export type Every = 'day' | 'week' | 'month' | 'year';

export interface Step {
  id: string;
  name: string;
  done: boolean;
}

export interface Task {
  id: string;
  name: string;
  list: string;
  /** When it was added, in milliseconds. Only used for ordering. */
  at: number;
  due?: Day;
  high?: boolean;
  /** `from` is the first date, so "every month on the 31st" survives short months. */
  repeat?: { every: Every; from: Day };
  notes?: string;
  steps?: Step[];
  /** The day it was finished. */
  done?: Day;
  /** Shared by every round of a repeating task. */
  series?: string;
}

export interface TaskList {
  id: string;
  name: string;
  order: number;
}

function plus(from: Day, every: Every, n: number): Day {
  if (every === 'day') return addDays(from, n);
  if (every === 'week') return addDays(from, n * 7);
  const d = toDate(from);
  const months = d.getMonth() + (every === 'month' ? n : n * 12);
  const last = new Date(d.getFullYear(), months + 1, 0, 12).getDate();
  return toDay(new Date(d.getFullYear(), months, Math.min(d.getDate(), last), 12));
}

/** The first date of the series after `after`. */
export function nextDate(repeat: { every: Every; from: Day }, after: Day): Day {
  const step = { day: 1, week: 7, month: 31, year: 366 }[repeat.every];
  // Jump close to the answer, never past it, then walk the last bit.
  let n = Math.max(1, Math.floor(daysBetween(repeat.from, after) / step));
  while (plus(repeat.from, repeat.every, n) <= after) n++;
  return plus(repeat.from, repeat.every, n);
}

/** The next round of a repeating task. Its id comes from the date, so two devices make the same one. */
export function nextRound(t: Task, doneOn: Day): Task | null {
  if (!t.repeat) return null;
  const due = nextDate(t.repeat, t.due && t.due > doneOn ? t.due : doneOn);
  const { done: _, ...rest } = t;
  const series = t.series ?? t.id;
  return { ...rest, id: `${series}@${due}`, series, due, ...(t.steps ? { steps: t.steps.map((s) => ({ ...s, done: false })) } : {}) };
}

const byImportance = (a: Task, b: Task) =>
  Number(!!b.high) - Number(!!a.high) || (a.due ?? '').localeCompare(b.due ?? '') || a.at - b.at;
const byDate = (a: Task, b: Task) => (a.due ?? '').localeCompare(b.due ?? '') || byImportance(a, b);

/** Splits tasks for the page. Overdue ones simply count as today. */
export function groups(tasks: Task[], now: Day) {
  const open = tasks.filter((t) => !t.done);
  return {
    today: [
      ...open.filter((t) => t.due && t.due <= now).sort(byImportance),
      ...tasks.filter((t) => t.done === now).sort((a, b) => a.at - b.at),
    ],
    later: open.filter((t) => t.due && t.due > now).sort(byDate),
    undated: open.filter((t) => !t.due).sort(byImportance),
  };
}

export const finished = (tasks: Task[]): Task[] =>
  tasks.filter((t) => t.done).sort((a, b) => b.done!.localeCompare(a.done!) || b.at - a.at);

export const finishedThisWeek = (tasks: Task[], now: Day): number =>
  tasks.filter((t) => t.done && t.done >= weekStart(now) && t.done <= now).length;

/** A past day in words, such as "Yesterday", "Friday" or "3 Dec". */
export function dayWord(day: Day, now: Day): string {
  const ago = daysBetween(day, now);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago === -1) return 'Tomorrow';
  return ago > 1 && ago < 7 ? toDate(day).toLocaleDateString('en-GB', { weekday: 'long' }) : shortDay(day);
}

/** The small line under a task. */
export function noteFor(t: Task, list: string, now: Day): string {
  const parts = [list];
  if (t.repeat) parts.push(`every ${t.repeat.every}`);
  if (!t.done && t.due && t.due < now) parts.push(`moved from ${dayWord(t.due, now).replace('Yesterday', 'yesterday')}`);
  if (t.steps?.length) parts.push(`${t.steps.filter((s) => s.done).length} of ${t.steps.length} steps`);
  return parts.join(', ');
}

export const PER_TASK = 5;
export const DAY_LIMIT = 25;

export const xpOn = (tasks: Task[], day: Day): number =>
  Math.min(DAY_LIMIT, tasks.filter((t) => t.done === day).length * PER_TASK);

/** Worked out from finished tasks every time. The daily limit keeps splitting tasks from paying off. */
export function xp(tasks: Task[], now: Day): number {
  const perDay = new Map<Day, number>();
  for (const t of tasks) if (t.done && t.done <= now) perDay.set(t.done, (perDay.get(t.done) ?? 0) + PER_TASK);
  return [...perDay.values()].reduce((sum, n) => sum + Math.min(DAY_LIMIT, n), 0);
}
