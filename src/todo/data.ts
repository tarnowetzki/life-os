import type { Write } from '../core/backend';
import { shortDay, today, type Day } from '../core/dates';
import type { Describe } from '../core/modules';
import { newId, store } from '../core/store';
import { nextRound, type Task, type TaskList } from './logic';

const MODULE = 'todo';
/** Raise this when the shape of these records changes in a way older versions can't read. */
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const remove = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const tasks = () => store.list<Task>(MODULE, 'task', SCHEMA);

/** What everyone starts with. A saved list with the same id replaces it. */
const STARTERS: TaskList[] = [
  { id: 'personal', name: 'Personal', order: 1 },
  { id: 'work', name: 'Work', order: 2 },
  { id: 'shopping', name: 'Shopping', order: 3 },
];
const COLOURS = ['#7fe3d1', '#ffbf96', '#74c8ff', '#b3adff', '#f2d479', '#f3a6c8'];

type SavedList = TaskList & { gone?: boolean };
const allLists = (): SavedList[] => {
  const saved = store.list<SavedList>(MODULE, 'list', SCHEMA);
  return [...STARTERS.filter((s) => !saved.some((l) => l.id === s.id)), ...saved];
};
export const lists = () =>
  allLists()
    .filter((l) => !l.gone)
    .sort((a, b) => a.order - b.order)
    .map((l) => ({ id: l.id, name: l.name, order: l.order, colour: COLOURS[(l.order - 1) % COLOURS.length] }));
export type List = ReturnType<typeof lists>[number];
export const listOf = (t: Task, all: List[]): List => all.find((l) => l.id === t.list) ?? all[0];

export type Draft = Omit<Task, 'id' | 'at' | 'done' | 'series'>;

/** Leaves out empty choices, and gives a repeating task a date to repeat from. */
function tidy(d: Draft): Draft {
  const due = d.due ?? (d.repeat ? today() : undefined);
  const steps = d.steps?.filter((s) => s.name.trim()).map((s) => ({ ...s, name: s.name.trim() }));
  return {
    name: d.name.trim(),
    list: d.list,
    ...(due ? { due } : {}),
    ...(d.high ? { high: true } : {}),
    ...(d.repeat && due ? { repeat: { every: d.repeat.every, from: d.repeat.from && d.due === due ? d.repeat.from : due } } : {}),
    ...(d.notes?.trim() ? { notes: d.notes.trim() } : {}),
    ...(steps?.length ? { steps } : {}),
  };
}

export const addTask = (d: Draft) => store.save([record('task', { id: newId(), at: Date.now(), ...tidy(d) } as Task)]);

export function editTask(t: Task, d: Draft) {
  // A new date or rhythm starts the repeat again from there.
  const moved = d.due !== t.due || d.repeat?.every !== t.repeat?.every;
  const repeat = d.repeat && { every: d.repeat.every, from: moved || !t.repeat ? (d.due ?? today()) : t.repeat.from };
  const kept = { id: t.id, at: t.at, ...(t.done ? { done: t.done } : {}), ...(t.series ? { series: t.series } : {}) };
  return store.save([record('task', { ...kept, ...tidy({ ...d, repeat }) } as Task)]);
}

export function finish(t: Task, day: Day = today()) {
  const next = nextRound(t, day);
  const isNew = next && !tasks().some((x) => x.id === next.id);
  return store.save([record('task', { ...t, done: day } as Task), ...(isNew ? [record('task', next)] : [])]);
}

export function reopen(t: Task) {
  const { done, ...open } = t;
  const next = done && nextRound(t, done);
  const made = next && tasks().find((x) => x.id === next.id);
  // Take back the round that finishing created, unless it has been changed since.
  const untouched = made && next && sameTask(made, next);
  return store.save([record('task', open), ...(untouched ? [remove('task', made.id)] : [])]);
}
const sameTask = (a: Task, b: Task) => {
  const flat = (t: Task) => JSON.stringify(Object.entries(t).sort(([x], [y]) => (x < y ? -1 : 1)));
  return flat(a) === flat(b);
};

export const toggle = (t: Task) => (t.done ? reopen(t) : finish(t));
export const toggleStep = (t: Task, step: string) =>
  store.save([record('task', { ...t, steps: t.steps?.map((s) => (s.id === step ? { ...s, done: !s.done } : s)) } as Task)]);
export const deleteTask = (t: Task) => store.save([remove('task', t.id)]);

export function addList(name: string): string {
  const id = newId();
  void store.save([record('list', { id, name, order: Math.max(...allLists().map((l) => l.order)) + 1 } as TaskList)]);
  return id;
}
export const renameList = (l: List, name: string) => store.save([record('list', { id: l.id, name, order: l.order } as TaskList)]);
/** Its tasks move to another list, so nothing disappears with it. */
export const deleteList = (l: List, to: string) =>
  store.save([
    record('list', { id: l.id, name: l.name, order: l.order, gone: true } as SavedList),
    ...tasks().filter((t) => t.list === l.id).map((t) => record('task', { ...t, list: to } as Task)),
  ]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'list') {
    const l = data as SavedList;
    return { what: `List: ${l.name}`, facts: [l.gone ? 'Deleted' : l.name] };
  }
  const t = data as Task;
  return {
    what: `To do: ${t.name}`,
    facts: [
      t.name,
      t.done ? `Finished ${shortDay(t.done)}` : 'Not finished',
      t.due ? `Due ${shortDay(t.due)}` : 'No date',
      `In ${lists().find((l) => l.id === t.list)?.name ?? 'a deleted list'}`,
      ...(t.high ? ['High priority'] : []),
      ...(t.repeat ? [`Every ${t.repeat.every}`] : []),
      ...(t.steps ?? []).map((s) => `${s.name}: ${s.done ? 'done' : 'not done'}`),
      ...(t.notes ? [t.notes] : []),
    ],
  };
};
