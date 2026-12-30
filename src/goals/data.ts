import { weights } from '../core/body';
import type { Write } from '../core/backend';
import { shortDay, today, type Day } from '../core/dates';
import type { Describe } from '../core/modules';
import { newId, store } from '../core/store';
import * as gym from '../modules/gym/data';
import { f1, RANKED } from '../modules/gym/logic';
import * as money from '../modules/money/data';
import { money as euro } from '../modules/money/parts';
import * as reading from '../modules/reading/data';
import { count } from '../modules/reading/logic';
import { trend } from '../modules/stats/logic';
import { follow, type Goal, type Link, type Point, type Source, type WeightGoal } from './logic';

const MODULE = 'goals';
export const SCHEMA = 1;
const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

/** What a goal can follow, and the module that has the entries. */
export const SOURCES: { id: Source; name: string; module: string }[] = [
  { id: 'invested', name: 'Money invested', module: 'money' },
  { id: 'weight', name: 'Body weight', module: 'stats' },
  { id: 'lift', name: 'A lift', module: 'gym' },
  { id: 'books', name: 'Books finished', module: 'reading' },
];
export const lifts = () => [...new Set([...RANKED, ...gym.trainedExercises()])].flatMap((id) => { const e = gym.find(id); return e && e.type === 'weight' ? [{ id, name: e.name }] : []; });
type Follows = Pick<Link, 'to' | 'day' | 'start' | 'exercise'>;
const added = (l: Follows, all: Point[]): Point[] => {
  let value = l.start;
  return all.filter((p) => p.day >= l.day).sort((a, b) => a.day.localeCompare(b.day)).map((p) => ({ day: p.day, value: (value += p.value) }));
};
/** How things stood on every day something was entered. What counts as saved is decided here and nowhere else. */
export function points(l: Follows): Point[] {
  if (l.to === 'weight') { const all = weights(); return all.map((w) => ({ day: w.day, value: trend(all, w.day) })); }
  if (l.to === 'lift') return gym.history(l.exercise ?? '').map((p) => ({ day: p.day, value: Math.max(0, ...p.sets.filter((s) => s.reps > 0).map((s) => s.kg)) }));
  if (l.to === 'books') return added(l, reading.books().flatMap((b) => (b.state === 'finished' && b.finished ? [{ day: b.finished, value: 1 }] : [])));
  return added(l, money.entries().filter((e) => e.side === 'invested' && !e.skipped).map((e) => ({ day: e.day, value: e.cents })));
}
/** How things stand now. Lifts count the heaviest so far. */
export function current(l: Follows): number | null {
  const all = points(l);
  return l.to === 'lift' ? (all.length ? Math.max(...all.map((p) => p.value)) : null) : all.at(-1)?.value ?? (l.to === 'weight' ? null : l.start);
}
const kg = (n: number) => `${f1(n)} kg`;
export const valueText = (l: Pick<Link, 'to'>, v: number) => (l.to === 'invested' ? euro(v) : l.to === 'books' ? count(v, 'book') : kg(v));
const stepText = (l: Link) => (v: number) => (l.to === 'books' ? `${valueText(l, v)} finished` : l.to === 'invested' ? `${valueText(l, v)} put aside` : l.to === 'lift' ? `Lift ${kg(v)}` : `Reach ${kg(v)}`);

export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA).map((g) => (g.link ? follow(g, points(g.link), stepText(g.link)) : g));
export function saveGoal(g: Omit<Goal, 'id' | 'at'> & { id?: string; at?: number }): string {
  const id: string = g.id ?? newId();
  const milestones = g.link ? [] : g.milestones.filter((m) => m.name.trim()).map((m) => ({ ...m, name: m.name.trim() }));
  void store.save([record('goal', { ...g, name: g.name.trim(), milestones, done: g.link ? undefined : g.done, id, at: g.at ?? Date.now() } as Goal)]);
  return id;
}
export const removeGoal = (id: string) => store.save([gone('goal', id)]);
const ticked = <T extends { done?: Day }>({ done, ...rest }: T, day: Day) => (done ? rest : { ...rest, done: day }) as T;
export const toggleMilestone = (g: Goal, id: string, day: Day = today()) => store.save([record('goal', { ...g, milestones: g.milestones.map((m) => (m.id === id ? ticked(m, day) : m)) } as Goal)]);
export const toggleGoal = (g: Goal, day: Day = today()) => store.save([record('goal', ticked(g, day))]);

/** There is one weight goal at a time. */
export const weightGoal = () => store.list<WeightGoal>(MODULE, 'weight', SCHEMA)[0] as WeightGoal | undefined;
export const saveWeightGoal = (g: Omit<WeightGoal, 'day'>, day: Day = today()) => store.save([record('weight', { id: 'now', day, ...g } as WeightGoal & { id: string })]);
export const removeWeightGoal = () => store.save([gone('weight', 'now')]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'weight') return { what: 'Weight goal', facts: [`${(data as WeightGoal).kg} kg`, `from ${(data as WeightGoal).start} kg on ${shortDay((data as WeightGoal).day)}`] };
  const g = data as Goal;
  return { what: `Goal: ${g.name}`, facts: [g.name, g.by ? `by ${shortDay(g.by)} ${g.by.slice(0, 4)}` : 'no date', ...(g.link ? [`up to ${valueText(g.link, g.link.target)}`] : []), g.done ? `reached ${shortDay(g.done)}` : 'not reached yet', ...(g.milestones ?? []).map((m) => `${m.name}: ${m.done ? 'done' : 'not done'}`)] };
};
