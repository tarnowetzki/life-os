import { inMonth, type Entry, type Month } from './logic';

/** Everything put aside up to the end of a month: what there was at the start, what was invested since, and what was moved to savings. */
export const saved = (all: Entry[], start: number, m: Month, savings = 0) =>
  start + savings + all.filter((e) => !e.skipped && e.side === 'invested' && e.day.slice(0, 7) <= m).reduce((n, e) => n + e.cents, 0);

const MOST_BARS = 40;
/** Bars of 1,000 euro, or of the next round size once there would be too many. */
export function tower(cents: number) {
  let size = 100_000;
  for (const up of [2.5, 2, 2]) if (cents / size > MOST_BARS) size *= up;
  while (cents / size > MOST_BARS) size *= 10;
  const bars = Math.floor(Math.max(0, cents) / size);
  return { size, bars, /** The one being filled, from 0 to 1. */ part: Math.max(0, cents) / size - bars };
}
/** Bars that this month brought, to make them stand out. */
export const newBars = (all: Entry[], start: number, m: Month) => {
  const now = saved(all, start, m), before = now - inMonth(all, m).filter((e) => e.side === 'invested').reduce((n, e) => n + e.cents, 0);
  const { size, bars } = tower(now);
  return Math.max(0, bars - Math.floor(Math.max(0, before) / size));
};
