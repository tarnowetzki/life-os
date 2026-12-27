import type { Built } from '../../core/modules';
import { done, habits, setCheck } from './data';
import { listFor, noteFor, xp } from './logic';
import { Screen } from './Screen';

export const discipline: Built = {
  Screen,
  today: (day) => {
    const d = done();
    return listFor(habits(), d, day).map((h) => {
      const isDone = !!d.get(h.id)?.has(day);
      return { key: h.id, name: h.name, note: noteFor(h, d, day), xp: 10, done: isDone, toggle: () => void setCheck(h.id, day, !isDone) };
    });
  },
  xp: (day) => xp(habits(), done(), day),
};
