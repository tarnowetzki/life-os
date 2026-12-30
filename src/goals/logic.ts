import type { Weighed } from '../core/body';
import { addDays, daysBetween, type Day } from '../core/dates';

export interface Milestone {
  id: string;
  name: string;
  done?: Day;
}
/** Where a goal gets its steps from, when it follows entries of a module. */
export type Source = 'invested' | 'weight' | 'lift' | 'books';
export interface Link {
  to: Source;
  /** The day counting began, and where things stood. */
  day: Day;
  start: number;
  /** In cents, kilos or books. */
  target: number;
  exercise?: string;
}
export interface Goal {
  id: string;
  name: string;
  at: number;
  /** With this, its steps are worked out from real entries and never saved. */
  link?: Link;
  /** The life area it belongs to, as a module id. */
  area?: string;
  by?: Day;
  milestones: Milestone[];
  /** The day it was reached. The person says so, ticking every milestone doesn't do it. */
  done?: Day;
}

/** How things stood on a day. */
export interface Point {
  day: Day;
  value: number;
}
const QUARTERS = [0.25, 0.5, 0.75, 1];
const rounded = (n: number, to: Source) => (to === 'books' ? Math.ceil(n - 1e-9) : to === 'invested' ? Math.round(n / 100) * 100 : Math.round(n * 10) / 10);
/** The values its steps stand for: every quarter of the way, without doubles. */
export const marks = (l: Link) => [...new Set(QUARTERS.map((q) => (q === 1 ? l.target : rounded(l.start + (l.target - l.start) * q, l.to))))].filter((v) => v !== l.start);
/** Fills in the steps of a goal that follows real entries. A step counts from the first day it was reached. */
export function follow(g: Goal, points: Point[], text: (value: number) => string): Goal {
  const l = g.link;
  if (!l) return g;
  const up = l.target >= l.start, later = points.filter((p) => p.day >= l.day).sort((a, b) => a.day.localeCompare(b.day));
  const when = (v: number) => later.find((p) => (up ? p.value >= v - 1e-9 : p.value <= v + 1e-9))?.day;
  const milestones = marks(l).map((v, i) => ({ id: `q${i}`, name: text(v), done: when(v) }));
  return { ...g, milestones, done: milestones.at(-1)?.done };
}

export const XP = { milestone: 10, goal: 50 };
/** The most milestones can bring in on one day, so splitting a goal into tiny steps doesn't pay. */
export const DAY_LIMIT = 30;

export const part = (g: Goal) => (g.done ? 1 : g.milestones.length ? g.milestones.filter((m) => m.done).length / g.milestones.length : 0);
export const next = (g: Goal) => (g.done ? undefined : g.milestones.find((m) => !m.done));
export const open = (all: Goal[]) => all.filter((g) => !g.done).sort((a, b) => (a.by ?? '9').localeCompare(b.by ?? '9') || a.at - b.at);
export const reached = (all: Goal[]) => all.filter((g) => g.done).sort((a, b) => b.done!.localeCompare(a.done!));
/** The time left in words. A date that went by is said plainly, without blame. */
export function timeLeft(g: Goal, now: Day): string | null {
  if (g.done || !g.by) return null;
  const n = daysBetween(now, g.by);
  if (n < 0) return 'The date has passed';
  if (n === 0) return 'Today';
  if (n === 1) return '1 day left';
  return n < 21 ? `${n} days left` : n < 60 ? `${Math.round(n / 7)} weeks left` : `${Math.round(n / 30.4)} months left`;
}
/** A goal only pays when it has a milestone, so that adding and ticking off empty ones brings nothing. */
export function xp(all: Goal[], now: Day): number {
  const days = new Map<Day, number>();
  for (const m of all.flatMap((g) => g.milestones)) if (m.done && m.done <= now) days.set(m.done, (days.get(m.done) ?? 0) + XP.milestone);
  return [...days.values()].reduce((n, d) => n + Math.min(DAY_LIMIT, d), 0) + all.filter((g) => g.done && g.done <= now && g.milestones.some((m) => m.done)).length * XP.goal;
}

export interface WeightGoal {
  day: Day;
  /** Weight when it was set. */
  start: number;
  kg: number;
  /** Kilos a week the person picked, for when the last weeks don't show where it is going. Always above 0. */
  pace?: number;
}
export const PACES = [0.1, 0.25, 0.5, 0.75];
/** Days the direction is worked out from, and how many it needs at least. */
const LOOK = 42, NEEDED = 14;
/** Slower than this is standing still: the ups and downs of a day are bigger. */
const STILL = 0.05;
/** The date is a guess, and beyond two years it isn't even that. */
const FAR = 730;

/** Kilos a week, as the straight line that fits the last weeks best. */
export function pace(all: Weighed[], now: Day): number | null {
  const list = all.filter((w) => w.day > addDays(now, -LOOK) && w.day <= now).map((w) => ({ x: daysBetween(now, w.day), y: w.kg }));
  if (list.length < 3 || Math.max(...list.map((w) => w.x)) - Math.min(...list.map((w) => w.x)) < NEEDED) return null;
  const mx = list.reduce((n, w) => n + w.x, 0) / list.length, my = list.reduce((n, w) => n + w.y, 0) / list.length;
  return (list.reduce((n, w) => n + (w.x - mx) * (w.y - my), 0) / list.reduce((n, w) => n + (w.x - mx) ** 2, 0)) * 7;
}
export type Estimate = { state: 'reached' } | { state: 'unknown' } | { state: 'still' } | { state: 'away' } | { state: 'far' } | { state: 'on'; day: Day; pace: number };
/** When a weight will be reached if things go on like in the last weeks. `current` is the evened out weight. */
export function estimate(all: Weighed[], current: number, goal: Pick<WeightGoal, 'start' | 'kg'>, now: Day): Estimate {
  const to = goal.kg - current;
  if (goal.kg >= goal.start ? to <= 0.05 : to >= -0.05) return { state: 'reached' };
  const p = pace(all, now);
  if (p === null) return { state: 'unknown' };
  if (Math.abs(p) < STILL) return { state: 'still' };
  if (Math.sign(p) !== Math.sign(to)) return { state: 'away' };
  const days = Math.ceil((to / p) * 7 - 1e-6);
  return days > FAR ? { state: 'far' } : { state: 'on', day: addDays(now, days), pace: p };
}
/** More than one percent of your weight in a week is quick enough to point out. */
/** The day at a pace that was picked. Null when it is too far off to say. */
export function planned(current: number, kg: number, perWeek: number, now: Day): Day | null {
  const days = Math.ceil((Math.abs(kg - current) / perWeek) * 7 - 1e-6);
  return days > FAR ? null : addDays(now, days);
}
export const tooFast = (p: number, current: number) => Math.abs(p) > current * 0.01;
