import type { Built } from '../../core/modules';
import { describe, goals, nightOf, nights, SCHEMA } from './data';
import { goalOn, slept, xp } from './logic';
import { Screen } from './Screen';

export const sleep: Built = {
  Screen,
  schema: SCHEMA,
  describe,
  today: () => [],
  xp: (day) => xp(nights(), goals(), day),
  ring: (day) => {
    const n = nightOf(day);
    return nights().length ? Math.min(100, ((n ? slept(n) : 0) / goalOn(goals(), day).minutes) * 100) : null;
  },
};
