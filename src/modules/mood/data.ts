import { shortDay, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { store } from '../../core/store';
import { ENERGY, MOODS, STRESS, type CheckIn } from './logic';

const MODULE = 'mood';
export const SCHEMA = 1;

export const checkIns = () => store.list<CheckIn>(MODULE, 'day', SCHEMA);
export const checkInOf = (day: Day) => checkIns().find((c) => c.day === day);
export const saveCheckIn = ({ day, mood, energy, stress, tags, note }: CheckIn) =>
  store.save([{ module: MODULE, kind: 'day', id: day, data: { day, mood, energy, stress, tags, note }, schema: SCHEMA }]);
export const removeCheckIn = (day: Day) => store.save([{ module: MODULE, kind: 'day', id: day, data: null, schema: SCHEMA }]);

export const describe: Describe = (_, __, data) => {
  const c = data as CheckIn;
  return {
    what: `Mood, ${shortDay(c.day)}`,
    facts: [MOODS[c.mood - 1], `energy: ${ENERGY[c.energy - 1].toLowerCase()}`, `stress: ${STRESS[c.stress - 1].toLowerCase()}`, ...(c.tags.length ? [c.tags.join(', ')] : []), ...(c.note ? [`note: ${c.note}`] : [])],
  };
};
