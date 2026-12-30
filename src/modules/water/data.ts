import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import type { Drink, Goal } from './logic';

const MODULE = 'water';
export const SCHEMA = 1;

export const drinks = () => store.list<Drink>(MODULE, 'drink', SCHEMA);
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export const drink = (ml: number, day: Day = today()) => store.save([{ module: MODULE, kind: 'drink', id: newId(), data: { day, at: Date.now(), ml }, schema: SCHEMA }]);
export const removeDrink = (id: string) => store.save([{ module: MODULE, kind: 'drink', id, data: null, schema: SCHEMA }]);
/** Takes back the last one of a day. */
export function undo(day: Day = today()) {
  const last = drinks().filter((d) => d.day === day).sort((a, b) => b.at - a.at)[0];
  return last ? removeDrink(last.id) : undefined;
}
export const saveGoal = (ml: number, day: Day = today()) => store.save([{ module: MODULE, kind: 'goal', id: day, data: { day, ml }, schema: SCHEMA }]);

export const describe: Describe = (kind, _, data) => {
  const v = data as Drink;
  return { what: `${kind === 'goal' ? 'Water goal from' : 'Water,'} ${shortDay(v.day)}`, facts: [`${v.ml} ml`] };
};
