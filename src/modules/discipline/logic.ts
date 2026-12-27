import { addDays, daysBetween, weekday, weekStart, type Day } from '../../core/dates';

export type Schedule =
  | { type: 'daily' }
  | { type: 'days'; days: number[] } // 1 is Monday
  | { type: 'weekly'; times: number };

export interface Habit {
  id: string;
  name: string;
  start: Day;
  order: number;
  /** Changing a schedule adds an entry, so past days keep the rule they were lived under. */
  schedules: { from: Day; schedule: Schedule }[];
  /** Set when archived: the habit stops being asked for from this day on. */
  end?: Day;
}

export interface Check {
  habit: string;
  day: Day;
  done: boolean;
}

export interface Quit {
  id: string;
  name: string;
  start: Day;
  order: number;
}

export interface Slip {
  id: string;
  quit: string;
  day: Day;
  trigger?: string;
}

/** Days ticked, per habit. */
export type Done = Map<string, Set<Day>>;

export function doneDays(checks: Check[]): Done {
  const out: Done = new Map();
  for (const c of checks) {
    if (!c.done) continue;
    if (!out.has(c.habit)) out.set(c.habit, new Set());
    out.get(c.habit)!.add(c.day);
  }
  return out;
}

export function scheduleOn(h: Habit, day: Day): Schedule {
  let current = h.schedules[0].schedule;
  for (const s of h.schedules) if (s.from <= day) current = s.schedule;
  return current;
}

export const activeOn = (h: Habit, day: Day) => day >= h.start && (!h.end || day < h.end);

/** Whether this exact day asks for the habit. Weekly habits never ask for one exact day. */
export function dueOn(h: Habit, day: Day): boolean {
  if (!activeOn(h, day)) return false;
  const s = scheduleOn(h, day);
  return s.type === 'daily' || (s.type === 'days' && s.days.includes(weekday(day)));
}

export function doneInWeek(done: Set<Day> | undefined, day: Day): number {
  const mon = weekStart(day);
  let n = 0;
  for (let i = 0; i < 7; i++) if (done?.has(addDays(mon, i))) n++;
  return n;
}

/** Habits to show for a day: everything due, plus weekly ones until their target is met. */
export function listFor(habits: Habit[], done: Done, day: Day): Habit[] {
  return habits
    .filter((h) => {
      if (!activeOn(h, day)) return false;
      const s = scheduleOn(h, day);
      if (s.type !== 'weekly') return dueOn(h, day);
      const d = done.get(h.id);
      return !!d?.has(day) || doneInWeek(d, day) < s.times;
    })
    .sort((a, b) => a.order - b.order);
}

/** How often a weekly habit was wanted in the week of `day`, allowing for a mid-week start or end. */
function wantedInWeek(h: Habit, mon: Day): number {
  let open = 0;
  let times = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(mon, i);
    if (!activeOn(h, day)) continue;
    const s = scheduleOn(h, day);
    if (s.type !== 'weekly') continue;
    open++;
    times = s.times;
  }
  return Math.min(open, times);
}

export interface Score {
  done: number;
  wanted: number;
}

/**
 * Done against wanted from `from` to `to`. Today, and the current week of a weekly habit, only
 * count once done, so nobody starts the morning with a lower score.
 */
export function score(h: Habit, done: Set<Day> | undefined, from: Day, to: Day, now: Day): Score {
  const out = { done: 0, wanted: 0 };
  const first = from > h.start ? from : h.start;
  for (let day = first; day <= to && day <= now; day = addDays(day, 1)) {
    if (!dueOn(h, day)) continue;
    const ok = !!done?.has(day);
    if (day === now && !ok) continue;
    out.wanted++;
    if (ok) out.done++;
  }
  for (let mon = weekStart(first); mon <= to && mon <= now; mon = addDays(mon, 7)) {
    const wanted = wantedInWeek(h, mon);
    if (!wanted) continue;
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(mon, i);
      if (done?.has(day) && activeOn(h, day) && scheduleOn(h, day).type === 'weekly') n++;
    }
    const got = Math.min(n, wanted);
    out.done += got;
    out.wanted += mon === weekStart(now) ? got : wanted;
  }
  return out;
}

export const percent = (s: Score): number | null => (s.wanted ? Math.round((s.done / s.wanted) * 100) : null);

export function total(habits: Habit[], done: Done, from: Day, to: Day, now: Day): Score {
  return habits.reduce(
    (sum, h) => {
      const s = score(h, done.get(h.id), from, to, now);
      return { done: sum.done + s.done, wanted: sum.wanted + s.wanted };
    },
    { done: 0, wanted: 0 },
  );
}

export interface Streak {
  length: number;
  unit: 'day' | 'week';
}

/**
 * Times in a row, counting back from now. One missed day is forgiven: it adds nothing but does
 * not break the run. A second miss within a week ends it. Weekly habits count weeks instead,
 * and end after two missed weeks in a row.
 */
export function streak(h: Habit, done: Set<Day> | undefined, now: Day): Streak {
  const weekly = scheduleOn(h, now).type === 'weekly';
  let length = 0;
  if (weekly) {
    let misses = 0;
    const thisWeek = weekStart(now);
    for (let mon = thisWeek; addDays(mon, 6) >= h.start; mon = addDays(mon, -7)) {
      const wanted = wantedInWeek(h, mon);
      if (!wanted) break;
      if (doneInWeek(done, mon) >= wanted) {
        length++;
        misses = 0;
      } else if (mon !== thisWeek && ++misses === 2) break;
    }
    return { length, unit: 'week' };
  }
  let missed: Day | null = null;
  for (let day = now; day >= h.start; day = addDays(day, -1)) {
    if (scheduleOn(h, day).type === 'weekly') break;
    if (!dueOn(h, day)) continue;
    if (done?.has(day)) length++;
    else if (day !== now) {
      if (missed && daysBetween(day, missed) < 7) break;
      missed = day;
    }
  }
  return { length, unit: 'day' };
}

export type DayState = 'all' | 'some' | 'none' | 'rest' | 'open' | 'out';

/** The colour of one day on the consistency chart. */
export function dayState(habits: Habit[], done: Done, day: Day, now: Day): { state: DayState; done: number; wanted: number } {
  if (day > now || !habits.some((h) => day >= h.start)) return { state: 'out', done: 0, wanted: 0 };
  let got = 0;
  let wanted = 0;
  for (const h of habits) {
    const ok = !!done.get(h.id)?.has(day) && activeOn(h, day);
    if (dueOn(h, day) || ok) wanted++;
    if (ok) got++;
  }
  const state =
    wanted === 0 ? 'rest' : got === wanted ? 'all' : day === now ? 'open' : got > 0 ? 'some' : 'none';
  return { state, done: got, wanted };
}

export interface QuitStats {
  days: number;
  longest: number;
  slips: number;
}

export function quitStats(q: Quit, slips: Slip[], now: Day): QuitStats {
  const days = [...new Set(slips.filter((s) => s.quit === q.id && s.day >= q.start && s.day <= now).map((s) => s.day))].sort();
  let from = q.start;
  let longest = 0;
  for (const d of days) {
    longest = Math.max(longest, daysBetween(from, d));
    from = d;
  }
  const current = Math.max(0, daysBetween(from, now));
  return { days: current, longest: Math.max(longest, current), slips: days.length };
}

const PER_CHECK = 10;
const FULL_DAY = 20;

/** Worked out from history every time, so changing these numbers re-scores the past fairly. */
export function xp(habits: Habit[], done: Done, now: Day): number {
  let sum = 0;
  const days = new Set<Day>();
  for (const h of habits) {
    for (const day of done.get(h.id) ?? []) {
      if (day > now || !activeOn(h, day)) continue;
      sum += PER_CHECK;
      days.add(day);
    }
  }
  for (const day of days) if (dayState(habits, done, day, now).state === 'all') sum += FULL_DAY;
  return sum;
}

export function describe(s: Schedule): string {
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'weekly') return s.times === 1 ? 'Once a week' : `${s.times} times a week`;
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return [...s.days].sort((a, b) => a - b).map((d) => names[d - 1]).join(', ');
}

/** The small line under a habit. */
export function noteFor(h: Habit, d: Done, day: Day): string {
  const s = scheduleOn(h, day);
  const run = streak(h, d.get(h.id), day);
  const parts = [s.type === 'weekly' ? `${doneInWeek(d.get(h.id), day)} of ${s.times} this week` : describe(s)];
  if (run.length > 1) parts.push(`${run.length}-${run.unit} streak`);
  return parts.join(', ');
}
