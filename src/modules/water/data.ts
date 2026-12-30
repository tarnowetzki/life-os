import type { Write } from '../../core/backend';
import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { habits, setCheck } from '../discipline/data';
import { FIRST_GLASS, goalOn, perDay, type Drink, type Goal } from './logic';

const MODULE = 'water';
export const SCHEMA = 1;

export const drinks = () => store.list<Drink>(MODULE, 'drink', SCHEMA);
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
const setting = <T,>(id: string) => store.get<{ value: T }>(MODULE, 'setting', id)?.value;
const set = (id: string, value: unknown) => ({ module: MODULE, kind: 'setting', id, data: { value }, schema: SCHEMA });
export const glass = () => setting<number>('glass') ?? FIRST_GLASS;
/** The habit that gets ticked when the target is reached. */
export const linked = () => { const id = setting<string>('habit'); return id ? habits().find((h) => h.id === id) : undefined; };
export const drunk = (day: Day) => perDay(drinks()).get(day) ?? 0;

/** Ticks the habit when the target is passed, and takes that back when it no longer is. */
async function change(day: Day, write: Write, by: number) {
  const before = drunk(day), goal = goalOn(goals(), day), h = linked();
  await store.save([write]);
  if (h && before < goal !== before + by < goal) await setCheck(h.id, day, by > 0);
}
export const drink = (ml: number, day: Day = today()) => change(day, { module: MODULE, kind: 'drink', id: newId(), data: { day, at: Date.now(), ml }, schema: SCHEMA }, ml);
/** Takes back the last one of a day. */
export async function undo(day: Day = today()) {
  const last = drinks().filter((d) => d.day === day).sort((a, b) => b.at - a.at)[0];
  if (last) await change(day, { module: MODULE, kind: 'drink', id: last.id, data: null, schema: SCHEMA }, -last.ml);
}
export const saveTarget = (count: number, glass: number, habit: string, day: Day = today()) => store.save([
  { module: MODULE, kind: 'goal', id: day, data: { day, ml: count * glass }, schema: SCHEMA }, set('glass', glass), set('habit', habit),
]);

export const describe: Describe = (kind, id, data) => {
  if (kind === 'setting') return { what: id === 'glass' ? 'Size of a glass' : 'Habit ticked by water', facts: id === 'glass' ? [`${(data as { value: number }).value} ml`] : [habits().find((h) => h.id === (data as { value: string }).value)?.name ?? 'none'] };
  const v = data as Drink;
  return { what: `${kind === 'goal' ? 'Water goal from' : 'Water,'} ${shortDay(v.day)}`, facts: [`${v.ml} ml`] };
};
