import { today, type Day } from './dates';
import { store } from './store';

/** Body weight, one record a day. It belongs to Body stats, and other modules read it from here. */
const MODULE = 'stats';
const SCHEMA = 1;
interface Weighed {
  day: Day;
  kg: number;
}

export const weights = (): Weighed[] =>
  store.list<Weighed>(MODULE, 'weight', SCHEMA).sort((a, b) => a.day.localeCompare(b.day));

/** The last known body weight on a day. Days before the first one use the first. */
export function weightOn(day: Day): number | null {
  const all = weights();
  return (all.findLast((w) => w.day <= day) ?? all[0])?.kg ?? null;
}

export const saveWeight = (kg: number, day: Day = today()) =>
  store.save([{ module: MODULE, kind: 'weight', id: day, data: { day, kg }, schema: SCHEMA }]);
