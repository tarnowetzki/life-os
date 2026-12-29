import type { Built } from '../../core/modules';
import { describe, entries, finished, goals, repeats, SCHEMA } from './data';
import { canFinish, goalIn, longMonth, monthOf, totals, toward, waiting, xp, XP } from './logic';
import { Screen } from './Screen';

export const money: Built = {
  Screen,
  schema: SCHEMA,
  describe,
  /** Only the last days of a month ask for something, and only from someone who uses it. */
  today: (day) => {
    const m = monthOf(day), left = waiting(repeats(), entries(), m).length;
    if (!canFinish(m, day) || (!left && !totals(entries(), m).any)) return [];
    return [{ key: 'month', name: `Finish your money for ${longMonth(m).split(' ')[0]}`, note: left ? `${left} still to confirm` : 'Check that everything is in', xp: XP.month, done: finished().includes(m) }];
  },
  xp: (day) => xp(entries(), goals(), finished(), day),
  ring: (day) => {
    const m = monthOf(day), goal = goalIn(goals(), m);
    return goal ? Math.min(100, Math.max(0, (toward(goal, totals(entries(), m)) / goal.cents) * 100)) : null;
  },
};
