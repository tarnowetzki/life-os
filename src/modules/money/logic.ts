import { addDays, toDate, type Day } from '../../core/dates';

/** "YYYY-MM" */
export type Month = string;
export type Side = 'in' | 'out' | 'invested';
/** All amounts are whole cents, so that adding them up never rounds. */
export interface Entry {
  id: string;
  day: Day;
  at: number;
  side: Side;
  category: string;
  /** Below zero only when a total was set lower than what was there. */
  cents: number;
  note: string;
  /** The repeating amount this belongs to. */
  repeat?: string;
  /** A repeating amount that doesn't happen this month. */
  skipped?: boolean;
  /** The difference that made up a total someone typed in. */
  total?: boolean;
}
/** An amount that comes back every month, to be confirmed. */
export interface Repeat {
  id: string;
  side: Side;
  category: string;
  cents: number;
  note: string;
  from: Month;
  until?: Month;
}
export interface Category {
  id: string;
  side: Side;
  name: string;
  at: number;
  gone?: boolean;
}
/** What to reach from a month on. Earlier months keep the goal they had. */
export interface Goal {
  month: Month;
  kind: 'invest' | 'left';
  cents: number;
}

export const XP = { month: 20, goal: 30 };
/** On how many of a month's last days it can be finished, and Today asks for it. */
export const LAST_DAYS = 3;
export const MOST = 1_000_000_000;
export const SIDES: Record<Side, { name: string; colour: string }> = {
  out: { name: 'Money out', colour: '#ffc06a' },
  in: { name: 'Money in', colour: '#8fb8ff' },
  invested: { name: 'Invested', colour: '#c3a2ff' },
};
const first = (side: Side, ...names: string[]): Category[] => names.map((name, at) => ({ id: `${side}-${name.toLowerCase()}`, side, name, at }));
export const FIRST: Category[] = [
  ...first('in', 'Wage', 'Stipend', 'Gifts', 'Other'),
  ...first('out', 'Rent', 'Utilities', 'Groceries', 'Transport', 'Clothing', 'Discretionary', 'Other'),
  ...first('invested', 'Investments'),
];

export const monthOf = (day: Day): Month => day.slice(0, 7);
export const addMonths = (m: Month, n: number): Month => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const lastDay = (m: Month): Day => addDays(`${addMonths(m, 1)}-01`, -1);
export const longMonth = (m: Month) => toDate(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export const euro = (cents: number) =>
  (cents / 100).toLocaleString('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
/** Reads "1850", "1,850.50" and "1.850,50". One or two digits after the last mark are cents. */
export function cents(text: string): number | null {
  const t = text.replace(/[€\s]/g, '');
  const m = /^(\d+|\d{1,3}(?:[.,]\d{3})+|)(?:[.,](\d{0,2}))?$/.exec(t);
  if (!m || (!m[1] && !m[2])) return null;
  const n = Number(m[1].replace(/\D/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return n <= MOST ? n : null;
}
export const typed = (n: number) => (Math.abs(n) / 100).toFixed(n % 100 ? 2 : 0);

/** The starting categories with every change on top. */
export function allCategories(changed: Category[]): Category[] {
  const by = new Map(FIRST.map((c) => [c.id, c]));
  for (const c of changed) by.set(c.id, c);
  return [...by.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

const real = (e: Entry) => !e.skipped;
export const inMonth = (all: Entry[], m: Month) => all.filter((e) => real(e) && monthOf(e.day) === m);
export const sum = (list: Entry[]) => list.reduce((t, e) => t + e.cents, 0);
export function totals(all: Entry[], m: Month) {
  const list = inMonth(all, m);
  const of = (side: Side) => sum(list.filter((e) => e.side === side));
  const t = { in: of('in'), out: of('out'), invested: of('invested') };
  return { ...t, left: t.in - t.out - t.invested, any: list.length > 0 };
}
export type Totals = ReturnType<typeof totals>;

/** What each category came to. One that was removed still shows in months where it was used. */
export function rows(all: Entry[], categories: Category[], side: Side, m: Month) {
  const list = inMonth(all, m).filter((e) => e.side === side);
  const known = categories.filter((c) => c.side === side);
  const lost = [...new Set(list.map((e) => e.category))].filter((id) => !known.some((c) => c.id === id)).map((id): Category => ({ id, side, name: 'Unknown', at: Infinity, gone: true }));
  return [...known, ...lost]
    .map((category) => ({ category, list: list.filter((e) => e.category === category.id) }))
    .filter((r) => !r.category.gone || r.list.length)
    .map((r) => ({ ...r, cents: sum(r.list) }));
}

/** Repeating amounts still to be confirmed in a month. */
export const waiting = (repeats: Repeat[], all: Entry[], m: Month) =>
  repeats.filter((r) => r.from <= m && (!r.until || m <= r.until) && !all.some((e) => e.repeat === r.id && monthOf(e.day) === m));
/** The same on every device, so confirming on two of them doesn't count twice. */
export const confirmId = (r: Repeat, m: Month) => `${r.id}-${m}`;

export const goalIn = (goals: Goal[], m: Month): Goal | undefined => goals.filter((g) => g.month <= m).sort((a, b) => a.month.localeCompare(b.month)).at(-1);
export const toward = (goal: Goal, t: Totals) => (goal.kind === 'invest' ? t.invested : t.left);
export const reached = (goal: Goal | undefined, t: Totals) => !!goal && t.any && toward(goal, t) >= goal.cents;
export const goalText = (goal: Goal, money: (n: number) => string) => (goal.kind === 'invest' ? `Invest ${money(goal.cents)} a month` : `Have ${money(goal.cents)} left over each month`);

export const canFinish = (m: Month, now: Day) => m < monthOf(now) || (m === monthOf(now) && now > addDays(lastDay(m), -LAST_DAYS));
/** Only finished months count. How much money there was makes no difference. */
export function xp(all: Entry[], goals: Goal[], finished: Month[], now: Day) {
  return finished.filter((m) => m <= monthOf(now)).reduce((n, m) => {
    const t = totals(all, m);
    return n + (t.any ? XP.month : 0) + (reached(goalIn(goals, m), t) ? XP.goal : 0);
  }, 0);
}

/** One place on the year's chart and grid for each month. */
export function year(all: Entry[], goals: Goal[], y: number, now: Day) {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${y}-${String(i + 1).padStart(2, '0')}`;
    const t = totals(all, month), goal = goalIn(goals, month);
    return { month, ...t, goal, value: goal ? toward(goal, t) : t.left, reached: reached(goal, t), later: month > monthOf(now) };
  });
}
/** A round number at or above the highest bar, with a few lines below it. */
export function scale(highest: number) {
  const top = Math.max(highest, 10_000);
  const size = 10 ** Math.floor(Math.log10(top / 2));
  const step = [1, 2, 5, 10].map((n) => n * size).find((s) => top / s <= 4)!;
  const max = Math.ceil(top / step) * step;
  return { max, lines: Array.from({ length: max / step }, (_, i) => (i + 1) * step) };
}
