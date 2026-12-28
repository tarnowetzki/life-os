import type { Built } from '../../core/modules';
import { checkIns, describe, SCHEMA } from './data';
import { xp } from './logic';
import { Screen } from './Screen';

export const mood: Built = { Screen, schema: SCHEMA, describe, today: () => [], xp: (day) => xp(checkIns(), day) };
