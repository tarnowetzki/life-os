import type { Day } from '../../core/dates';

/** One glass or bottle. Each has its own record, so drinks added on two devices add up. */
export interface Drink {
  id: string;
  day: Day;
  at: number;
  ml: number;
}
export interface Goal {
  day: Day;
  ml: number;
}
export const FIRST_GOAL = 2000;
export const FIRST_GLASS = 250;
/** Counts in glasses, without a needless ".0". */
export const glasses = (ml: number, glass: number) => String(Math.round((ml / glass) * 10) / 10);
export const XP = 5;

export const goalOn = (all: Goal[], day: Day) => all.filter((g) => g.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.ml ?? FIRST_GOAL;
export function perDay(all: Drink[]): Map<Day, number> {
  const out = new Map<Day, number>();
  for (const d of all) out.set(d.day, (out.get(d.day) ?? 0) + d.ml);
  return out;
}
/** How full the glass is, from 0 to 1. More than the goal doesn't show as something to aim for. */
export const full = (all: Drink[], goals: Goal[], day: Day) => Math.min(1, (perDay(all).get(day) ?? 0) / goalOn(goals, day));
/** Only for reaching the goal, never for drinking more. */
export const xp = (all: Drink[], goals: Goal[], now: Day) => [...perDay(all)].filter(([d, ml]) => d <= now && ml >= goalOn(goals, d)).length * XP;
export const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/0$/, '')} l`;
