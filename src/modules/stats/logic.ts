import type { Weighed } from '../../core/body';
import { addDays, daysBetween, type Day } from '../../core/dates';

/** Weight with the daily ups and downs evened out: weighings close to the day count most. */
export function trend(all: Weighed[], day: Day): number {
  let sum = 0, total = 0;
  for (const w of all) {
    const share = Math.exp(-Math.abs(daysBetween(w.day, day)) / 7);
    sum += w.kg * share;
    total += share;
  }
  return sum / total;
}

/** The change over about four weeks, once there is enough to compare. */
export function change(all: Weighed[]): string | null {
  const last = all.at(-1);
  if (!last || !all.some((w) => { const d = daysBetween(w.day, last.day); return d >= 21 && d <= 42; })) return null;
  const diff = Math.round((trend(all, last.day) - trend(all, addDays(last.day, -28))) * 10) / 10;
  return diff === 0 ? 'About the same as four weeks ago.' : `About ${Math.abs(diff)} kg ${diff < 0 ? 'less' : 'more'} than four weeks ago.`;
}
