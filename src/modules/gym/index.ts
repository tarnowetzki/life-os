import type { Built } from '../../core/modules';
import { days } from './data';
import { xp } from './logic';
import { Screen } from './Screen';

export const gym: Built = {
  Screen,
  // Workouts are logged here, not ticked off, so they stay out of the ring for now.
  today: () => [],
  xp: (day) => xp(days(), day),
};
