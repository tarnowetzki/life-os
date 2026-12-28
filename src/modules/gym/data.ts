import type { Write } from '../../core/backend';
import { weightOn } from '../../core/body';
import { today, type Day } from '../../core/dates';
import { newId, store } from '../../core/store';
import list from './exercises.json';
import {
  bestOf, inOrder, MUSCLES, trainedDays, type Activity, type Exercise, type Kind, type Muscle, type Past, type Planned, type Range, type Session, type Split, type Table,
} from './logic';

const MODULE = 'gym';
/** Raise this when the shape of these records changes in a way older versions can't read. */
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const remove = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });
const read = <T>(kind: string) => store.list<T>(MODULE, kind, SCHEMA);

/** Works something out once, until the saved data changes. */
function once<T>(work: () => T): () => T {
  let at = -1;
  let value: T;
  return () => {
    if (at !== store.version) {
      value = work();
      at = store.version;
    }
    return value;
  };
}

// ---- exercises ----

const BUILT_IN = list as Exercise[];
/** Built-in ones, the user's own, and the weight steps they changed. */
const library = once(() => {
  const all = new Map(BUILT_IN.map((e) => [e.id, e]));
  for (const e of read<Exercise>('exercise')) all.set(e.id, { ...e, own: true });
  for (const t of read<{ step: number }>('step')) {
    const e = all.get(t.id);
    if (e) all.set(t.id, { ...e, step: t.step });
  }
  return all;
});
export const find = (id: string) => library().get(id);
export const exercises = () => [...library().values()];

export function addExercise(name: string, main: Muscle): string {
  const id = newId();
  void store.save([record('exercise', { id, name, main, helpers: [], type: 'weight', step: 2.5, low: 8, high: 10 } as Exercise)]);
  return id;
}
export function setStep(exercise: string, step: number) {
  dropUntouched();
  return store.save([record('step', { id: exercise, step } as { id: string })]);
}

// ---- the split ----

const PRESETS: Record<string, { name: string; times: number; week: (number | null)[]; workouts: [string, string][] }> = {
  ppl: { name: 'Push, pull, legs', times: 4, week: [0, 1, null, 2, null, 0, null], workouts: [
    ['Push', 'bench-press overhead-press incline-dumbbell-press lateral-raise triceps-pushdown'],
    ['Pull', 'deadlift barbell-row lat-pulldown biceps-curl'],
    ['Legs', 'squat romanian-deadlift leg-press leg-curl calf-raise'],
  ] },
  ul: { name: 'Upper, lower', times: 4, week: [0, 1, null, 0, 1, null, null], workouts: [
    ['Upper', 'bench-press barbell-row overhead-press lat-pulldown biceps-curl triceps-pushdown'],
    ['Lower', 'squat romanian-deadlift leg-press calf-raise cable-crunch'],
  ] },
  pplul: { name: 'Push, pull, legs, upper, lower', times: 5, week: [0, 1, 2, null, 3, 4, null], workouts: [
    ['Push', 'bench-press overhead-press incline-dumbbell-press lateral-raise triceps-pushdown'],
    ['Pull', 'deadlift barbell-row lat-pulldown biceps-curl'],
    ['Legs', 'squat romanian-deadlift leg-press leg-curl calf-raise'],
    ['Upper', 'bench-press barbell-row overhead-press lat-pulldown biceps-curl triceps-pushdown'],
    ['Lower', 'squat romanian-deadlift leg-press calf-raise cable-crunch'],
  ] },
  full: { name: 'Full body', times: 3, week: [0, null, 1, null, 0, null, null], workouts: [
    ['Full body A', 'squat bench-press barbell-row lateral-raise cable-crunch'],
    ['Full body B', 'deadlift overhead-press lat-pulldown leg-press biceps-curl'],
  ] },
  one: { name: 'One area a day', times: 5, week: [0, 1, 2, 3, 4, null, null], workouts: [
    ['Chest', 'bench-press incline-dumbbell-press cable-fly dip'],
    ['Back', 'deadlift barbell-row lat-pulldown'],
    ['Shoulders', 'overhead-press lateral-raise face-pull'],
    ['Legs', 'squat romanian-deadlift leg-curl calf-raise'],
    ['Arms', 'biceps-curl hammer-curl triceps-pushdown skull-crusher'],
  ] },
  blank: { name: 'Blank', times: 3, week: [0, null, null, null, null, null, null], workouts: [['Workout 1', '']] },
};
export const presets = Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name }));

export const plan = (e: Exercise): Planned => ({ exercise: e.id, sets: 3, low: e.low, high: e.high });
export function presetSplit(id: string): Split {
  const p = PRESETS[id];
  return {
    preset: id, mode: 'order', times: p.times, week: p.week.map((n) => (n === null ? null : `${id}-${n}`)),
    workouts: p.workouts.map(([name, ids], n) => ({ id: `${id}-${n}`, name, exercises: ids.split(' ').filter(Boolean).map((x) => plan(BUILT_IN.find((e) => e.id === x)!)) })),
  };
}
const saved = () => store.get<Split>(MODULE, 'split', 'main');
export const hasSplit = () => !!saved();
/** Until they choose, everyone starts from push, pull, legs. */
export const split = once<Split>(() => saved() ?? presetSplit('ppl'));
export function saveSplit(s: Split) {
  dropUntouched();
  return store.save([record('split', { ...s, id: 'main' })]);
}

/** The rep range in the split, or the usual one for an exercise that isn't in it. */
export function rangeFor(exercise: string): Range {
  for (const w of split().workouts) for (const p of w.exercises) if (p.exercise === exercise) return p;
  const e = find(exercise);
  return { low: e?.low ?? 8, high: e?.high ?? 10 };
}

// ---- training ----

export const sessions = once(() => inOrder(read<Session>('session')));
export const activities = once(() => inOrder(read<Activity>('activity')));
export const days = once(() => trainedDays(sessions(), activities()));

const pasts = once(() => {
  const out = new Map<string, (Past & { session: string })[]>();
  for (const s of sessions()) for (const x of s.exercises) {
    const e = find(x.exercise);
    if (!e || !x.sets.length) continue;
    if (!out.has(e.id)) out.set(e.id, []);
    out.get(e.id)!.push({ day: s.day, sets: x.sets, best: bestOf(x.sets, e, weightOn(s.day)), session: s.id });
  }
  return out;
});
/** Every session of one exercise, oldest first. With `before`, only what came before that session, or up to that day. */
export function history(exercise: string, before?: Session | Day): Past[] {
  const all = pasts().get(exercise) ?? [];
  if (!before) return all;
  if (typeof before === 'string') return all.filter((p) => p.day <= before);
  const at = all.findIndex((p) => p.session === before.id);
  return at < 0 ? all.filter((p) => p.day <= before.day) : all.slice(0, at);
}
export const trainedExercises = () => [...pasts().keys()];

/** What a change to an earlier one replaces. It keeps its place in the day. */
type Was = { id: string; at: number };
const place = (was?: Was): Was => ({ id: was?.id ?? newId(), at: was?.at ?? Date.now() });

export function saveSession(s: Omit<Session, 'id' | 'at'>, was?: Was): string {
  const { id, at } = place(was);
  void store.save([record('session', { ...s, id, at } as Session)]);
  return id;
}
export const deleteSession = (id: string) => store.save([remove('session', id)]);

export const saveActivity = (a: Omit<Activity, 'id' | 'at'>, was?: Was) => {
  const { id, at } = place(was);
  void store.save([record('activity', { ...a, id, at } as Activity)]);
  return id;
};
export const deleteActivity = (id: string) => store.save([remove('activity', id)]);
export const lastOf = (kind: Kind, name?: string, until?: Day) => activities().findLast((a) => a.kind === kind && (!name || a.name === name) && (!until || a.day <= until));

/** Changing something logged before, or adding something to an earlier day. */
export interface Edit {
  day: Day;
  session?: Session;
  activity?: Activity;
}

// ---- cardio and sport ----

/** How speed is shown: minutes per km, km per hour, or not at all. */
export type Speed = 'pace' | 'speed' | null;
const m = (text: string) => text.split(' ').filter((x): x is Muscle => (MUSCLES as readonly string[]).includes(x));
export const KNOWN: Record<string, { kind: 'cardio' | 'sport'; speed: Speed; muscles: Muscle[] }> = {
  Run: { kind: 'cardio', speed: 'pace', muscles: m('quads hamstrings glutes calves') },
  Bike: { kind: 'cardio', speed: 'speed', muscles: m('quads glutes') },
  Row: { kind: 'cardio', speed: 'pace', muscles: m('back quads biceps') },
  Swim: { kind: 'cardio', speed: 'pace', muscles: m('back shoulders') },
  Walk: { kind: 'cardio', speed: 'pace', muscles: m('calves') },
  Elliptical: { kind: 'cardio', speed: null, muscles: m('quads glutes') },
  'Stair climber': { kind: 'cardio', speed: null, muscles: m('glutes quads calves') },
  Skipping: { kind: 'cardio', speed: null, muscles: m('calves shoulders') },
  Football: { kind: 'sport', speed: null, muscles: m('quads hamstrings calves') },
  Tennis: { kind: 'sport', speed: null, muscles: m('shoulders forearms quads calves') },
  Climbing: { kind: 'sport', speed: null, muscles: m('back forearms biceps') },
  Padel: { kind: 'sport', speed: null, muscles: m('shoulders forearms quads') },
  Basketball: { kind: 'sport', speed: null, muscles: m('quads calves shoulders') },
  Boxing: { kind: 'sport', speed: null, muscles: m('shoulders core triceps') },
};
/** Names done before come first, newest first, then the known ones. */
export function activityNames(kind: 'cardio' | 'sport'): { name: string; done: boolean }[] {
  const done = [...new Set(activities().filter((a) => a.kind === kind).reverse().map((a) => a.name))];
  const known = Object.keys(KNOWN).filter((n) => KNOWN[n].kind === kind && !done.includes(n));
  return [...done.map((name) => ({ name, done: true })), ...known.map((name) => ({ name, done: false }))];
}

// ---- strength table ----

export const table = () => store.get<{ value: Table }>(MODULE, 'setting', 'strength-table')?.value ?? null;
export const setTable = (value: Table) => store.save([record('setting', { id: 'strength-table', value } as { id: string })]);

// ---- workouts in progress ----

export interface DraftSet {
  kg: string;
  reps: string;
  ok: boolean;
}
export interface Draft {
  day: Day;
  at: number;
  exercises: { exercise: string; low: number; high: number; sets: DraftSet[] }[];
}
/**
 * A half-finished workout stays on this device until it is finished, so closing the app between
 * sets loses nothing. It is not part of the saved data, because it changes with every key.
 */
const KEY = 'lifeos-gym-drafts';
const KEEP = 12 * 3_600_000;
type Drafts = Record<string, Draft>;
let drafts: Drafts | undefined;
function open(): Drafts {
  if (!drafts) {
    try {
      drafts = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Drafts;
    } catch {
      drafts = {};
    }
  }
  for (const [id, d] of Object.entries(drafts)) if (Date.now() - d.at > KEEP) delete drafts[id];
  return drafts;
}
export const draft = (workout: string): Draft | undefined => open()[workout];
export const openDraft = () => Object.entries(open()).sort((a, b) => b[1].at - a[1].at).find(([, d]) => started(d))?.[0];
const started = (d?: Draft) => !!d?.exercises.some((e) => e.sets.some((s) => s.ok));
export function setDraft(workout: string, exercises: Draft['exercises'] | null, day?: Day) {
  const all = open();
  const was = all[workout];
  // The day of the first tick counts, so a late workout doesn't jump to tomorrow at midnight.
  if (exercises) all[workout] = { day: day ?? (started(was) ? was.day : today()), at: Date.now(), exercises };
  else delete all[workout];
  localStorage.setItem(KEY, JSON.stringify(all));
}
/** Boxes filled in under the old plan are worked out again, unless the workout has begun. */
function dropUntouched() {
  for (const [id, d] of Object.entries(open())) if (!started(d)) setDraft(id, null);
}
