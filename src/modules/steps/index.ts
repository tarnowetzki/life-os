import { allSteps, daySteps, describeSteps, goals, SCHEMA } from '../../core/steps';
import type { Built } from '../../core/modules';
import { goalOn, xp } from './logic';
import { Screen } from './Screen';

export const steps: Built = {
  Screen,
  schema: SCHEMA,
  describe: describeSteps,
  today: () => [],
  xp: (day) => xp(allSteps(), goals(), day),
  ring: (day) => {
    const s = daySteps(day);
    return allSteps().length ? Math.min(100, ((s?.steps ?? 0) / goalOn(goals(), day)) * 100) : null;
  },
};
