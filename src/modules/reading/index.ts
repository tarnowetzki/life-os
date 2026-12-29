import type { Built } from '../../core/modules';
import { books, describe, goals, log, onToday, SCHEMA, sessions } from './data';
import { goalOn, goalText, share, xp, XP } from './logic';
import { Screen } from './Screen';

export const reading: Built = {
  Screen,
  schema: SCHEMA,
  describe,
  /** Only for someone who asked for it. */
  today: (day) => {
    if (!onToday()) return [];
    const now = books().filter((b) => b.state === 'reading');
    return [{ key: 'goal', name: `Read ${goalText(goalOn(goals(), day))}`, note: now.length === 1 ? now[0].title : 'Your daily goal', xp: XP.goal, done: share(log(), goals(), day) >= 1 }];
  },
  xp: (day) => xp(books(), sessions(), goals(), day),
  ring: (day) => (sessions().length ? Math.min(100, share(log(), goals(), day) * 100) : null),
};
