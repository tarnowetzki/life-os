import type { Built } from '../../core/modules';
import { shortDay } from '../../core/dates';
import { days, find, hasSplit, presets, SCHEMA, sessions, split } from './data';
import { count, scheduled, setsText, TUNING, xp, type Activity, type Exercise, type Session, type Split } from './logic';
import { Screen } from './Screen';

export const gym: Built = {
  Screen,
  schema: SCHEMA,
  describe: (kind, id, data) => {
    if (kind === 'session') {
      const s = data as Session;
      const lines = s.exercises.map((x) => {
        const e = find(x.exercise);
        return e ? `${e.name}: ${setsText(x.sets, e)}` : count(x.sets.length, 'set');
      });
      return { what: `${s.name} workout, ${shortDay(s.day)}`, facts: [shortDay(s.day), ...lines] };
    }
    if (kind === 'activity') {
      const a = data as Activity;
      return { what: `${a.name}, ${shortDay(a.day)}`, facts: [shortDay(a.day), `${a.minutes} min`, ...(a.km ? [`${a.km} km`] : []), ['Easy', 'Moderate', 'Hard'][a.effort]] };
    }
    if (kind === 'split') {
      const s = data as Split;
      const name = presets.find((p) => p.id === s.preset)?.name ?? 'Your own';
      return { what: 'Your split', facts: [name, count(s.times, 'day') + ' a week', ...s.workouts.map((w) => `${w.name}: ${count(w.exercises.length, 'exercise')}`)] };
    }
    if (kind === 'exercise') return { what: `Exercise: ${(data as Exercise).name}`, facts: [(data as Exercise).name] };
    if (kind === 'step') return { what: `${find(id)?.name ?? 'Exercise'}: weight step`, facts: [`${(data as { step: number }).step} kg`] };
    return { what: 'Strength rank table', facts: [String((data as { value: string }).value)] };
  },
  today: (day) => {
    // Someone who never set Gym up has nothing planned, even though it suggests a split.
    if (!hasSplit() && !sessions().length) return [];
    const w = scheduled(split(), sessions(), days(), day);
    if (!w) return [];
    // A day earns XP once, so a run earlier today already brought it in.
    const earned = !w.done && days().has(day);
    return [{ key: 'workout', name: `${w.name} workout`, note: `${count(w.exercises, 'exercise')}, ${count(w.sets, 'set')}`, xp: earned ? 0 : TUNING.xpPerDay, done: w.done }];
  },
  xp: (day) => xp(days(), day),
};
