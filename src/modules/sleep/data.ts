import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { store } from '../../core/store';
import { long, QUALITY, slept, type Goal, type Night } from './logic';

const MODULE = 'sleep';
export const SCHEMA = 1;

export const nights = () => store.list<Night>(MODULE, 'night', SCHEMA);
export const nightOf = (day: Day) => nights().find((n) => n.day === day);
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);

export const saveNight = ({ day, bed, up, quality }: Night) =>
  store.save([{ module: MODULE, kind: 'night', id: day, data: { day, bed, up, quality }, schema: SCHEMA }]);
export const removeNight = (day: Day) => store.save([{ module: MODULE, kind: 'night', id: day, data: null, schema: SCHEMA }]);
export const saveGoal = (minutes: number, bedtime: string, day: Day = today()) =>
  store.save([{ module: MODULE, kind: 'goal', id: day, data: { day, minutes, bedtime }, schema: SCHEMA }]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'goal') {
    const g = data as Goal;
    return { what: `Sleep goal from ${shortDay(g.day)}`, facts: [long(g.minutes), `bedtime ${g.bedtime}`] };
  }
  const n = data as Night;
  return { what: `Sleep, ${shortDay(n.day)}`, facts: [`${n.bed} to ${n.up}`, long(slept(n)), QUALITY[n.quality - 1]] };
};
