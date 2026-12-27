import type { Built } from '../../core/modules';
import { days, hasSplit, sessions, split } from './data';
import { count, scheduled, TUNING, xp } from './logic';
import { Screen } from './Screen';

export const gym: Built = {
  Screen,
  today: (day) => {
    // Someone who never set Gym up has nothing planned, even though it suggests a split.
    if (!hasSplit() && !sessions().length) return [];
    const w = scheduled(split(), sessions(), days(), day);
    if (!w) return [];
    // A day earns XP once, so a run earlier today already brought it in.
    const earned = !w.done && days().has(day);
    return [{ key: 'workout', name: `${w.name} workout`, note: `${count(w.exercises, 'exercise')}, ${count(w.sets, 'set')}`, xp: earned ? 0 : TUNING.xpPerDay, done: w.done }];
  },
  xp: (day) => xp(days(), day),
};
