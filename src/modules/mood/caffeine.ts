import { addDays, daysBetween, type Day } from '../../core/dates';
import { clock, minutes } from '../sleep/logic';
import { ENOUGH, mean, type Pair } from './logic';

/** Times are "HH:MM" on that day's own clock. */
export interface Drink {
  day: Day;
  time: string;
  name: string;
  mg: number;
}
export interface Level {
  day: Day;
  time: string;
  /** 1 is empty, 5 is full of energy. */
  energy: number;
}

/** Typical amounts for a normal cup or can. The first five follow USDA's food data. */
export const DRINKS = [
  { name: 'Coffee', mg: 95 }, { name: 'Espresso', mg: 65 }, { name: 'Tea', mg: 45 },
  { name: 'Energy drink', mg: 80 }, { name: 'Cola', mg: 30 }, { name: 'Pre-workout', mg: 200 },
];
/** What EFSA considers safe in a day for most healthy adults. */
export const DAY_LIMIT = 400;
/** Half is gone after about 5 hours in healthy adults, though it differs from 1.5 to 9.5 (NCBI, NBK223808). */
const HALF = 300;
/** Minutes until a drink counts in full. */
const RISE = 45;
/** From here on it counts as late. */
export const LATE = 960;

/** Minutes from the start of `day`. */
const since = (day: Day, e: { day: Day; time: string }) => daysBetween(day, e.day) * 1440 + minutes(e.time);
export const inOrder = <T extends { time: string }>(l: T[]) => [...l].sort((a, b) => a.time.localeCompare(b.time));

/** Roughly how much caffeine is still in the body, `at` minutes from the start of `day`. */
export function left(drinks: Drink[], day: Day, at: number): number {
  return drinks.reduce((sum, d) => {
    const ago = at - since(day, d);
    return ago <= 0 || ago > 2880 ? sum : sum + d.mg * Math.min(1, ago / RISE) * 0.5 ** (Math.max(0, ago - RISE) / HALF);
  }, 0);
}
export const total = (drinks: Drink[], day: Day) => drinks.filter((d) => d.day === day).reduce((t, d) => t + d.mg, 0);
/** The day's energy, to start the evening check-in from. */
export function usual(levels: Level[], day: Day): number {
  const l = levels.filter((e) => e.day === day).map((e) => e.energy);
  return l.length ? Math.round(mean(l)) : 0;
}

/** The usual drinks and the person's own, each with the amount used last. */
export function menu(drinks: Drink[], now: Day): { name: string; mg: number }[] {
  const last = new Map<string, Drink>();
  for (const d of [...drinks].sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time))) last.set(d.name, d);
  const own = [...last.values()].filter((d) => d.day > addDays(now, -90) && !DRINKS.some((x) => x.name === d.name));
  return [...DRINKS.map((x) => ({ name: x.name, mg: last.get(x.name)?.mg ?? x.mg })), ...own.reverse().slice(0, 6).map(({ name, mg }) => ({ name, mg }))];
}

/** The hours to draw: usually 6 to midnight, wider when an entry or the bedtime falls outside. */
export function span(entries: { time: string }[], bedtime: string | null) {
  const bed = bedtime === null ? null : minutes(bedtime) + (minutes(bedtime) < 720 ? 1440 : 0);
  const from = Math.min(360, ...entries.map((e) => Math.floor(minutes(e.time) / 60) * 60));
  const to = Math.max(1440, bed === null ? 0 : Math.ceil((bed + 30) / 60) * 60);
  const lines: number[] = [];
  for (let m = Math.ceil(from / 180) * 180; m <= to; m += 180) lines.push(m);
  return { from, to, bed, lines };
}
export const hour = (m: number) => clock(m);

/** Compares nights after late caffeine with the others, over evenings where something was logged. */
export function lateSleep(drinks: Drink[], levels: Level[], nights: { day: Day; bed: string; up: string; slept: number }[]): Pair | null {
  const logged = new Set([...drinks, ...levels].map((e) => e.day));
  const late: number[] = [], other: number[] = [];
  for (const n of nights) {
    const evening = addDays(n.day, -1);
    if (!logged.has(evening)) continue;
    const bed = minutes(n.bed) + (minutes(n.bed) >= minutes(n.up) ? 0 : 1440);
    (drinks.some((d) => { const at = since(evening, d); return at >= LATE && at <= bed; }) ? late : other).push(n.slept);
  }
  if (late.length < ENOUGH || other.length < ENOUGH) return null;
  return { title: 'Sleep after late caffeine', time: true, sides: [{ name: 'After 16:00', value: mean(late) }, { name: 'Earlier or none', value: mean(other) }] };
}
