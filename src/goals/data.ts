import type { Write } from '../core/backend';
import { shortDay, today, type Day } from '../core/dates';
import type { Describe } from '../core/modules';
import { newId, store } from '../core/store';
import type { Goal, WeightGoal } from './logic';

const MODULE = 'goals';
export const SCHEMA = 1;
const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export function saveGoal(g: Omit<Goal, 'id' | 'at'> & { id?: string; at?: number }): string {
  const id: string = g.id ?? newId();
  const milestones = g.milestones.filter((m) => m.name.trim()).map((m) => ({ ...m, name: m.name.trim() }));
  void store.save([record('goal', { ...g, name: g.name.trim(), milestones, id, at: g.at ?? Date.now() } as Goal)]);
  return id;
}
export const removeGoal = (id: string) => store.save([gone('goal', id)]);
const ticked = <T extends { done?: Day }>({ done, ...rest }: T, day: Day) => (done ? rest : { ...rest, done: day }) as T;
export const toggleMilestone = (g: Goal, id: string, day: Day = today()) => store.save([record('goal', { ...g, milestones: g.milestones.map((m) => (m.id === id ? ticked(m, day) : m)) } as Goal)]);
export const toggleGoal = (g: Goal, day: Day = today()) => store.save([record('goal', ticked(g, day))]);

/** There is one weight goal at a time. */
export const weightGoal = () => store.list<WeightGoal>(MODULE, 'weight', SCHEMA)[0] as WeightGoal | undefined;
export const saveWeightGoal = (kg: number, start: number, day: Day = today()) => store.save([record('weight', { id: 'now', day, start, kg } as WeightGoal & { id: string })]);
export const removeWeightGoal = () => store.save([gone('weight', 'now')]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'weight') return { what: 'Weight goal', facts: [`${(data as WeightGoal).kg} kg`, `from ${(data as WeightGoal).start} kg on ${shortDay((data as WeightGoal).day)}`] };
  const g = data as Goal;
  return { what: `Goal: ${g.name}`, facts: [g.name, g.by ? `by ${shortDay(g.by)} ${g.by.slice(0, 4)}` : 'no date', g.done ? `reached ${shortDay(g.done)}` : 'not reached yet', ...g.milestones.map((m) => `${m.name}: ${m.done ? 'done' : 'not done'}`)] };
};
