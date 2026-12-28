import type { Built } from '../../core/modules';
import { describe, entries, entriesOn, goals, SCHEMA } from './data';
import { goalOn, total, xp } from './logic';
import { Screen } from './Screen';

export const diet: Built = {
  Screen,
  schema: SCHEMA,
  describe,
  today: () => [],
  xp: (day) => xp(entries(), goals(), day),
  ring: (day) => {
    const goal = goalOn(goals(), day)?.kcal;
    return goal ? Math.min(100, (total(entriesOn(day)).kcal / goal) * 100) : null;
  },
};
