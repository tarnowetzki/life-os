import type { Write } from './backend';
import { shortDay, today, type Day } from './dates';
import type { Describe } from './modules';
import { store } from './store';

/** Body weight, one record a day. It belongs to Body stats, and other modules read it from here. */
const MODULE = 'stats';
export const SCHEMA = 1;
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

/** Steps and energy from moving, one record a day. They come from the iPhone. */
export interface Steps {
  steps: number;
  kcal: number;
}
export const daySteps = (day: Day) =>
  store.list<Steps & { day: Day }>(MODULE, 'steps', SCHEMA).find((s) => s.day === day);
export const writeSteps = (day: Day, s: Steps): Write => ({ module: MODULE, kind: 'steps', id: day, data: { day, ...s }, schema: SCHEMA });

export const describeBody: Describe = (kind, _, data) => {
  if (kind === 'steps') {
    const s = data as Steps & { day: Day };
    return { what: `Steps, ${shortDay(s.day)}`, facts: [`${s.steps.toLocaleString('en-GB')} steps`, `${s.kcal} kcal`] };
  }
  const w = data as Weighed;
  return { what: `Body weight, ${shortDay(w.day)}`, facts: [`${w.kg} kg`] };
};
