import { describeBody, SCHEMA } from '../../core/body';
import type { Built } from '../../core/modules';
import { Screen } from './Screen';

export const stats: Built = {
  Screen,
  schema: SCHEMA,
  describe: describeBody,
  today: () => [],
  xp: () => 0,
};
