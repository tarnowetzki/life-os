import type { Built } from '../../core/modules';
import { shortDay } from '../../core/dates';
import { done, habits, quits, SCHEMA, setCheck } from './data';
import { describe, listFor, noteFor, xp, type Check, type Habit, type Quit, type Slip } from './logic';
import { Screen } from './Screen';

const named = (l: { id: string; name: string }[], id: string) => l.find((x) => x.id === id)?.name ?? 'A deleted entry';

export const discipline: Built = {
  Screen,
  schema: SCHEMA,
  describe: (kind, _, data) => {
    if (kind === 'check') {
      const c = data as Check;
      return { what: `${named(habits(), c.habit)}, ${shortDay(c.day)}`, facts: [c.done ? 'Done' : 'Not done'] };
    }
    if (kind === 'slip') {
      const s = data as Slip;
      return { what: `${named(quits(), s.quit)}: slip`, facts: [shortDay(s.day), s.trigger ?? 'No reason given'] };
    }
    if (kind === 'quit') {
      const q = data as Quit;
      return { what: `Quitting: ${q.name}`, facts: [q.name, `Since ${shortDay(q.start)}`] };
    }
    const h = data as Habit;
    return { what: `Habit: ${h.name}`, facts: [h.name, describe(h.schedules.at(-1)!.schedule), h.end ? `Archived ${shortDay(h.end)}` : 'Active'] };
  },
  today: (day) => {
    const d = done();
    return listFor(habits(), d, day).map((h) => {
      const isDone = !!d.get(h.id)?.has(day);
      return { key: h.id, name: h.name, note: noteFor(h, d, day), xp: 10, done: isDone, toggle: () => void setCheck(h.id, day, !isDone) };
    });
  },
  xp: (day) => xp(habits(), done(), day),
};
