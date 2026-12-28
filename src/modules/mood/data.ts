import { shortDay, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import type { Drink, Level } from './caffeine';
import { ENERGY, MOODS, STRESS, type CheckIn } from './logic';

const MODULE = 'mood';
export const SCHEMA = 1;

export const checkIns = () => store.list<CheckIn>(MODULE, 'day', SCHEMA);
export const checkInOf = (day: Day) => checkIns().find((c) => c.day === day);
export const saveCheckIn = ({ day, mood, energy, stress, tags, note }: CheckIn) =>
  store.save([{ module: MODULE, kind: 'day', id: day, data: { day, mood, energy, stress, tags, note }, schema: SCHEMA }]);
export const removeCheckIn = (day: Day) => store.save([{ module: MODULE, kind: 'day', id: day, data: null, schema: SCHEMA }]);

export const drinks = () => store.list<Drink>(MODULE, 'caffeine', SCHEMA);
export const levels = () => store.list<Level>(MODULE, 'energy', SCHEMA);
export const saveDrink = ({ day, time, name, mg }: Drink, id: string = newId()) =>
  store.save([{ module: MODULE, kind: 'caffeine', id, data: { day, time, name, mg }, schema: SCHEMA }]);
export const saveLevel = ({ day, time, energy }: Level, id: string = newId()) =>
  store.save([{ module: MODULE, kind: 'energy', id, data: { day, time, energy }, schema: SCHEMA }]);
export const removeEntry = (kind: 'caffeine' | 'energy', id: string) => store.save([{ module: MODULE, kind, id, data: null, schema: SCHEMA }]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'caffeine') {
    const d = data as Drink;
    return { what: `${d.name}, ${shortDay(d.day)}`, facts: [d.time, d.name, `${d.mg} mg of caffeine`] };
  }
  if (kind === 'energy') {
    const l = data as Level;
    return { what: `Energy, ${shortDay(l.day)}`, facts: [l.time, ENERGY[l.energy - 1]] };
  }
  const c = data as CheckIn;
  return {
    what: `Mood, ${shortDay(c.day)}`,
    facts: [MOODS[c.mood - 1], `energy: ${ENERGY[c.energy - 1].toLowerCase()}`, `stress: ${STRESS[c.stress - 1].toLowerCase()}`, ...(c.tags.length ? [c.tags.join(', ')] : []), ...(c.note ? [`note: ${c.note}`] : [])],
  };
};
