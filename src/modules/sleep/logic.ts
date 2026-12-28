import { addDays, monthName, shortDay, toDate, type Day } from '../../core/dates';

/** A night belongs to the day you woke up on. Times are "HH:MM" on that day's own clock. */
export interface Night {
  day: Day;
  bed: string;
  up: string;
  /** 1 is bad, 5 is great. */
  quality: number;
}
/** What to aim for from a day on. Earlier nights keep the goal they had. */
export interface Goal {
  day: Day;
  minutes: number;
  bedtime: string;
}

/** What someone starts with before choosing a goal. */
export const FIRST_GOAL = { minutes: 480, bedtime: '23:00' };
export const QUALITY = ['Bad', 'Poor', 'Okay', 'Good', 'Great'];
/** Minutes either side of the chosen bedtime that still count as on time. */
export const LEEWAY = 30;
export const XP = { enough: 10, onTime: 5 };
const DAY = 1440, NOON = 720;

export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const wrap = (m: number) => ((Math.round(m) % DAY) + DAY) % DAY;
export const clock = (m: number) => `${String(Math.floor(wrap(m) / 60)).padStart(2, '0')}:${String(wrap(m) % 60).padStart(2, '0')}`;
export const later = (t: string, by: number) => clock(minutes(t) + by);

/** How long the night was, also right when the clocks change. */
export function slept(n: Pick<Night, 'day' | 'bed' | 'up'>): number {
  const at = (day: Day, t: string) => toDate(day).setHours(0, minutes(t), 0, 0);
  const bedDay = minutes(n.bed) >= minutes(n.up) ? addDays(n.day, -1) : n.day;
  return Math.round((at(n.day, n.up) - at(bedDay, n.bed)) / 60_000);
}
export const long = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;

export const goalOn = (goals: Goal[], day: Day): Pick<Goal, 'minutes' | 'bedtime'> =>
  goals.filter((g) => g.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1) ?? FIRST_GOAL;

export const enough = (n: Night, goals: Goal[]) => slept(n) >= goalOn(goals, n.day).minutes;
export function onTime(n: Night, goals: Goal[]) {
  const off = wrap(minutes(n.bed) - minutes(goalOn(goals, n.day).bedtime));
  return Math.min(off, DAY - off) <= LEEWAY;
}
export const xp = (nights: Night[], goals: Goal[], now: Day) =>
  nights.filter((n) => n.day <= now).reduce((sum, n) => sum + (enough(n, goals) ? XP.enough : 0) + (onTime(n, goals) ? XP.onTime : 0), 0);

export function against(m: number, goal: number): string {
  const off = Math.abs(m - goal);
  const text = off < 60 ? `${off} ${off === 1 ? 'minute' : 'minutes'}` : off % 60 ? long(off) : `${off / 60} ${off === 60 ? 'hour' : 'hours'}`;
  return off === 0 ? 'Exactly your goal' : m < goal ? `${text} short of your goal` : `${text} over your goal`;
}

/** The times to start from when filling in a night. */
export function suggest(nights: Night[], goals: Goal[], day: Day): Pick<Night, 'bed' | 'up'> {
  const last = nights.filter((n) => n.day < day).sort((a, b) => a.day.localeCompare(b.day)).at(-1);
  if (last) return { bed: last.bed, up: last.up };
  const g = goalOn(goals, day);
  return { bed: g.bedtime, up: later(g.bedtime, g.minutes) };
}

export type Range = 'week' | 'month' | 'year';
const DAYS = { week: 7, month: 30, year: 365 };

export function summary(nights: Night[], goals: Goal[], now: Day, range: Range) {
  const inside = nights.filter((n) => n.day <= now && n.day > addDays(now, -DAYS[range]));
  if (!inside.length) return null;
  const quality = inside.map((n) => n.quality).sort((a, b) => a - b);
  return {
    of: inside.length,
    average: Math.round(inside.reduce((t, n) => t + slept(n), 0) / inside.length),
    enough: inside.filter((n) => enough(n, goals)).length,
    onTime: inside.filter((n) => onTime(n, goals)).length,
    quality: QUALITY[quality[Math.floor(quality.length / 2)] - 1],
  };
}

/** Counted from noon, so that evenings and mornings follow each other. */
export const fromNoon = (t: string) => wrap(minutes(t) - NOON);
export const noonClock = (m: number) => clock(m + NOON);

export interface Column {
  key: string;
  label: string;
  text: string;
  /** Minutes from noon to noon, or nothing for a night that wasn't filled in. */
  from?: number;
  to?: number;
  bright: boolean;
  /** The day to open when it is clicked. A month has none. */
  day?: Day;
}

/** One bar a night, or for a year one a month with its average night. */
export function columns(nights: Night[], goals: Goal[], now: Day, range: Range): Column[] {
  if (range === 'year') {
    const [y, m] = now.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const month = new Date(y, m - 12 + i, 1, 12);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      const inside = nights.filter((n) => n.day.startsWith(key) && n.day <= now);
      const name = month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      const base = { key, label: monthName(`${key}-01`) };
      if (!inside.length) return { ...base, bright: false, text: `${name}: no nights yet` };
      const mean = (of: (n: Night) => number) => Math.round(inside.reduce((t, n) => t + of(n), 0) / inside.length);
      const from = mean((n) => fromNoon(n.bed)), length = mean(slept);
      return { ...base, from, to: from + length, bright: length >= goalOn(goals, inside.map((n) => n.day).sort().at(-1)!).minutes, text: `${name}: ${long(length)} a night, usually ${noonClock(from)} to ${noonClock(from + length)}` };
    });
  }
  const by = new Map(nights.map((n) => [n.day, n]));
  return Array.from({ length: DAYS[range] }, (_, i) => {
    const day = addDays(now, i - DAYS[range] + 1);
    const n = by.get(day);
    const label = day === now ? 'Today' : range === 'week' ? toDate(day).toLocaleDateString('en-GB', { weekday: 'short' }) : (DAYS[range] - 1 - i) % 7 === 0 ? shortDay(day) : '';
    const base = { key: day, day, label };
    if (!n) return { ...base, bright: false, text: `${shortDay(day)}: not filled in` };
    const from = fromNoon(n.bed), length = slept(n);
    return { ...base, from, to: from + length, bright: enough(n, goals), text: `${shortDay(day)}: ${n.bed} to ${n.up}, ${long(length)}, ${QUALITY[n.quality - 1].toLowerCase()}` };
  });
}

/** The hours the chart shows, with a line every few hours. */
export function hours(bars: Column[], bedtime: string) {
  const bed = fromNoon(bedtime);
  const low = Math.min(bed - LEEWAY, ...bars.flatMap((b) => b.from ?? [])), high = Math.max(bed + 480, ...bars.flatMap((b) => b.to ?? []));
  const step = high - low > 960 ? 240 : 120;
  const from = Math.floor(low / 60) * 60, to = Math.ceil(high / 60) * 60;
  const lines: number[] = [];
  for (let m = Math.ceil(from / step) * step; m <= to; m += step) lines.push(m);
  return { from, to, lines };
}
