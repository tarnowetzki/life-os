import type { Built } from '../../core/modules';
import { describe, focuses, SCHEMA, targets } from './data';
import { share, xp } from './logic';
import { Screen } from './Screen';

export const deepwork: Built = {
  Screen,
  schema: SCHEMA,
  describe,
  today: () => [],
  xp: (day) => xp(focuses(), targets(), day),
  ring: (day) => (focuses().length ? Math.min(100, share(focuses(), targets(), day) * 100) : null),
};
