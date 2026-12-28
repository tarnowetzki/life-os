import { addDays, monthName, shortDay, toDate, weekStart, type Day } from '../../core/dates';

/** How a day was. Mood, energy and stress go from 1 to 5. */
export interface CheckIn {
  day: Day;
  mood: number;
  energy: number;
  stress: number;
  tags: string[];
  note: string;
}

export const MOODS = ['Awful', 'Low', 'Okay', 'Good', 'Great'];
export const COLOURS = ['#e0796b', '#ffbf96', '#f2d479', '#a9dfae', '#7fe3d1'];
export const ENERGY = ['Empty', 'Tired', 'Fine', 'Lively', 'Full of energy'];
export const STRESS = ['Calm', 'A little', 'Some', 'A lot', 'Too much'];
export const TAGS = ['Work', 'Friends', 'Family', 'Training', 'Sleep', 'Food', 'Health', 'Weather', 'Rest'];
/** The same for every answer, so a bad day costs nothing. */
export const XP = 5;
/** The hour from which Today asks how the day was. */
export const EVENING = 18;
/** Days needed on each side before two kinds of days are compared. */
export const ENOUGH = 5;
export const LONG_NIGHT = 420;

export const xp = (all: CheckIn[], now: Day) => all.filter((c) => c.day <= now).length * XP;
export const mean = (l: number[]) => l.reduce((t, n) => t + n, 0) / l.length;
const one = (n: number) => n.toFixed(1);

export const inWords = (c: CheckIn) => [`${ENERGY[c.energy - 1]}, ${['calm', 'a little stress', 'some stress', 'a lot of stress', 'too much stress'][c.stress - 1]}`, c.tags.join(', ')].filter(Boolean);

/** What can be picked: the usual ones and the person's own from the last half year. */
export function choices(all: CheckIn[], now: Day, extra: string[] = []): string[] {
  const own = all.filter((c) => c.day > addDays(now, -182)).flatMap((c) => c.tags);
  return [...new Set([...TAGS, ...own, ...extra])];
}
/** Adds one of your own, or picks the same one when it is there already. */
export function addTag(text: string, known: string[]): string | null {
  const name = text.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!name) return null;
  return known.find((t) => t.toLowerCase() === name.toLowerCase()) ?? name.charAt(0).toUpperCase() + name.slice(1);
}

export type Range = 'week' | 'month' | 'year';
const DAYS = { week: 7, month: 30, year: 365 };

export function summary(all: CheckIn[], now: Day, range: Range): string | null {
  const inside = all.filter((c) => c.day <= now && c.day > addDays(now, -DAYS[range]));
  if (!inside.length) return null;
  const mood = inside.map((c) => c.mood).sort((a, b) => a - b);
  return `Usually ${MOODS[mood[Math.floor(mood.length / 2)] - 1].toLowerCase()}. Energy ${one(mean(inside.map((c) => c.energy)))} and stress ${one(mean(inside.map((c) => c.stress)))} out of 5.`;
}

export interface Point {
  key: string;
  label: string;
  text: string;
  mood?: number;
  energy?: number;
  /** The day to open when it is clicked. A month has none. */
  day?: Day;
}

const dayText = (c: CheckIn) => `${shortDay(c.day)}: ${MOODS[c.mood - 1].toLowerCase()}, energy ${c.energy} and stress ${c.stress} out of 5`;

/** One point a day, or for a year one a month with its averages. */
export function points(all: CheckIn[], now: Day, range: Range): Point[] {
  if (range === 'year') {
    const [y, m] = now.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const month = new Date(y, m - 12 + i, 1, 12);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      const name = month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      const inside = all.filter((c) => c.day.startsWith(key) && c.day <= now);
      const base = { key, label: monthName(`${key}-01`) };
      if (!inside.length) return { ...base, text: `${name}: no days yet` };
      const mood = mean(inside.map((c) => c.mood)), energy = mean(inside.map((c) => c.energy));
      return { ...base, mood, energy, text: `${name}: mood ${one(mood)} and energy ${one(energy)} out of 5, over ${inside.length} ${inside.length === 1 ? 'day' : 'days'}` };
    });
  }
  const by = new Map(all.map((c) => [c.day, c]));
  return Array.from({ length: DAYS[range] }, (_, i) => {
    const day = addDays(now, i - DAYS[range] + 1);
    const c = by.get(day);
    const label = day === now ? 'Today' : range === 'week' ? toDate(day).toLocaleDateString('en-GB', { weekday: 'short' }) : (DAYS[range] - 1 - i) % 7 === 0 ? shortDay(day) : '';
    return { key: day, day, label, ...(c ? { mood: c.mood, energy: c.energy, text: dayText(c) } : { text: `${shortDay(day)}: not filled in` }) };
  });
}

/** Five weeks from Monday to Sunday, up to and including this one. */
export function calendar(all: CheckIn[], now: Day) {
  const by = new Map(all.map((c) => [c.day, c]));
  const first = addDays(weekStart(now), -28);
  return Array.from({ length: 35 }, (_, i) => addDays(first, i)).filter((d) => d <= now).map((day) => {
    const c = by.get(day);
    return { day, mood: c?.mood, text: c ? dayText(c) : `${shortDay(day)}: not filled in` };
  });
}

export interface Pair {
  title: string;
  /** The values are minutes instead of 1 to 5. */
  time?: boolean;
  sides: { name: string; value: number }[];
}

/** Compares two kinds of days, once there are enough of both. */
export function pair(title: string, all: CheckIn[], of: (c: CheckIn) => number, side: (c: CheckIn) => boolean | null, yes: string, no: string): Pair | null {
  const on = all.filter((c) => side(c) === true).map(of), off = all.filter((c) => side(c) === false).map(of);
  if (on.length < ENOUGH || off.length < ENOUGH) return null;
  return { title, sides: [{ name: yes, value: mean(on) }, { name: no, value: mean(off) }] };
}

/** `nights` holds the minutes slept, and `trained` the days with training. Either is left out when its module is off. */
export function together(all: CheckIn[], nights: Map<Day, number> | null, trained: Set<Day> | null): Pair[] {
  // Days from before someone used Gym say nothing about training.
  const since = trained && [...trained].sort()[0];
  return [
    nights && pair('Energy and sleep', all, (c) => c.energy, (c) => { const m = nights.get(c.day); return m === undefined ? null : m >= LONG_NIGHT; }, '7 hours or more', 'Less than 7 hours'),
    trained && since && pair('Mood and training', all, (c) => c.mood, (c) => (c.day < since ? null : trained.has(c.day)), 'Days you trained', 'Other days'),
  ].filter((p): p is Pair => !!p);
}

/** What was picked most on good and great days. */
export function onGoodDays(all: CheckIn[]): string[] {
  const good = all.filter((c) => c.mood >= 4);
  if (good.length < ENOUGH) return [];
  const times = new Map<string, number>();
  for (const t of good.flatMap((c) => c.tags)) times.set(t, (times.get(t) ?? 0) + 1);
  return [...times].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
}
