import { addDays, daysBetween, weekStart, type Day } from '../../core/dates';
import { RANKS } from '../../core/ranks';
import body from './body.json';

export const MUSCLES = ['chest', 'back', 'shoulders', 'traps', 'biceps', 'triceps', 'forearms', 'core', 'quads', 'hamstrings', 'glutes', 'calves'] as const;
export type Muscle = (typeof MUSCLES)[number];
export const BODY = body as { outline: string; front: Partial<Record<Muscle, string>>; back: Partial<Record<Muscle, string>> };

export interface Exercise {
  id: string;
  name: string;
  main: Muscle;
  helpers: Muscle[];
  /** `body`: kg is what you add to your own weight. `time`: seconds take the place of reps. */
  type: 'weight' | 'body' | 'time';
  step: number;
  low: number;
  high: number;
  own?: boolean;
}

export interface SetDone {
  kg: number;
  reps: number;
}
export interface Planned {
  exercise: string;
  sets: number;
  low: number;
  high: number;
}
export interface Workout {
  id: string;
  name: string;
  exercises: Planned[];
}
export interface Split {
  preset: string;
  mode: 'order' | 'week';
  times: number;
  /** A workout id for each day from Monday, or null for rest. */
  week: (string | null)[];
  workouts: Workout[];
}
export interface Session {
  id: string;
  day: Day;
  /** When it was saved, for ordering within a day. */
  at: number;
  workout: string;
  name: string;
  /** The range is kept, so changing the split later doesn't rewrite the past. */
  exercises: { exercise: string; low: number; high: number; sets: SetDone[] }[];
}
export type Kind = 'weights' | 'cardio' | 'sport';
export interface Activity {
  id: string;
  day: Day;
  at: number;
  kind: 'cardio' | 'sport';
  name: string;
  minutes: number;
  km?: number;
  /** 0 easy, 1 moderate, 2 hard. */
  effort: number;
  muscles: Muscle[];
  intervals?: { rounds: number; hard: number; easy: number };
}

/** One session of one exercise. `best` is the estimated max, or reps or seconds where there is none. */
export interface Past {
  day: Day;
  sets: SetDone[];
  best: number;
}

/** The numbers most likely to change after trying them for a while. */
export const TUNING = {
  /** Under this many sets, a muscle needs this many days. */
  recovery: [{ under: 3, days: 1 }, { under: 7, days: 2 }, { under: Infinity, days: 3 }],
  /** Days after easy, moderate and hard cardio or sport. */
  effortDays: [1, 2, 3],
  helperShare: 0.5,
  labelWindow: 28,
  improving: 0.01,
  slipping: -0.03,
  xpPerDay: 80,
};
export const STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10];

const round = (n: number, places: number) => String(Math.round(n * 10 ** places) / 10 ** places);
export const f1 = (n: number) => round(n, 1);
export const kgText = (n: number) => round(n, 2);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const listing = (l: string[], word = 'and') => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${word} ${l.at(-1)}`);
export const count = (n: number, word: string) => `${f1(n)} ${word}${n === 1 ? '' : 's'}`;

const most = (sets: SetDone[], of: 'kg' | 'reps') => Math.max(...sets.map((s) => s[of]));
const least = (sets: SetDone[], of: 'kg' | 'reps') => Math.min(...sets.map((s) => s[of]));

/** The most you could probably lift once. An estimate, and a rough one at high reps. */
export const estimate = (kg: number, reps: number) => (reps < 1 || kg <= 0 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30));

export type Unit = 'kg' | 'reps' | 'seconds';
export const unitOf = (e: Exercise, bodyWeight: number | null): Unit =>
  e.type === 'time' ? 'seconds' : e.type === 'body' && bodyWeight === null ? 'reps' : 'kg';
export const withUnit = (n: number, u: Unit) => `${f1(n)} ${u === 'seconds' ? 's' : u}`;

export function bestOf(sets: SetDone[], e: Exercise, bodyWeight: number | null): number {
  const u = unitOf(e, bodyWeight);
  return Math.max(0, ...sets.map((s) => (u !== 'kg' ? s.reps : estimate(s.kg + (e.type === 'body' ? bodyWeight! : 0), s.reps))));
}

/** "60 kg × 9, 9, 8", or the short form that suits the exercise. */
export function loadText(kg: number, e: Exercise): string {
  return e.type === 'weight' ? `${kgText(kg)} kg` : kg > 0 ? `+${kgText(kg)} kg` : '';
}
const amount = (load: string, reps: string, e: Exercise) => {
  const n = e.type === 'time' ? `${reps} s` : load ? reps : `${reps} reps`;
  return load ? `${load} × ${n}` : n;
};
export const setText = (s: SetDone, e: Exercise) => amount(loadText(s.kg, e), String(s.reps), e);
export const setsText = (sets: SetDone[], e: Exercise) =>
  sets.every((s) => s.kg === sets[0].kg)
    ? amount(loadText(sets[0].kg, e), sets.map((s) => s.reps).join(', '), e)
    : sets.map((s) => setText(s, e)).join(', ');

// ---- moving up in weight ----

export interface Range {
  low: number;
  high: number;
}
export const rangeText = (r: Range) => (r.low === r.high ? String(r.low) : `${r.low} to ${r.high}`);

/** One set went past the top of the range, and every set reached the bottom. */
export const readyToMoveUp = (sets: SetDone[], r: Range) => sets.length > 0 && most(sets, 'reps') > r.high && least(sets, 'reps') >= r.low;

/** In the last two sessions no set reached the bottom of the range, and the weight was not lowered in between. */
export function belowRange(past: Past[], r: Range): boolean {
  const two = past.slice(-2);
  return two.length === 2 && two.every((p) => most(p.sets, 'reps') < r.low) && most(two[1].sets, 'kg') >= most(two[0].sets, 'kg');
}

export type Advice =
  | { kind: 'first' }
  | { kind: 'up' | 'back'; kg: number; sets: SetDone[] }
  | { kind: 'rep'; set: number; reps: number; sets: SetDone[] }
  | { kind: 'bottom'; kg: number; set: number; reps: number; sets: SetDone[] };

export function advise(past: Past[], r: Range, e: Exercise): Advice {
  const last = past.at(-1)?.sets;
  if (!last) return { kind: 'first' };
  const top = most(last, 'kg');
  if (readyToMoveUp(last, r)) return { kind: 'up', kg: top + e.step, sets: last.map((s) => ({ kg: s.kg + e.step, reps: r.low })) };
  // Something you lift needs some weight left. Added weight can go down to nothing.
  const lighter = e.type === 'weight' ? top - e.step : Math.max(0, top - e.step);
  if (belowRange(past, r) && top > 0 && (e.type !== 'weight' || lighter > 0)) {
    return { kind: 'back', kg: lighter, sets: last.map((s) => ({ kg: Math.max(0, s.kg - e.step), reps: r.low })) };
  }
  const low = least(last, 'reps');
  const set = last.findIndex((s) => s.reps === low);
  // One more second is nothing to aim for, so holds go up in fives.
  const more = e.type === 'time' ? 5 : 1;
  const sets = last.map((s, i) => (i === set ? { ...s, reps: s.reps + more } : s));
  return most(last, 'reps') > r.high
    ? { kind: 'bottom', kg: top + e.step, set, reps: low + more, sets }
    : { kind: 'rep', set, reps: low + more, sets };
}

/** What a workout starts with: last time's numbers, or the next weight when it is time to move up. */
export function startSets(past: Past[], plan: Planned, e: Exercise): { kg: string; reps: string; ok: boolean }[] {
  const last = past.at(-1)?.sets;
  const a = advise(past, plan, e);
  const from = a.kind === 'up' ? a.sets : last;
  return Array.from({ length: Math.max(1, plan.sets) }, (_, i) => {
    const s = from && (from[i] ?? from.at(-1)!);
    return { kg: s ? kgText(s.kg) : e.type === 'weight' ? '' : '0', reps: String(s ? s.reps : plan.low), ok: false };
  });
}

/** What a set should be next, in words. */
const goalText = (kg: number, reps: number, e: Exercise) => (loadText(kg, e) || e.type !== 'body' ? setText({ kg, reps }, e) : `your own weight × ${reps}`);
const repsText = (n: number, e: Exercise) => (e.type === 'time' ? `${n} seconds` : count(n, 'rep'));

/** The advice above the sets. */
export function adviceText(a: Advice, past: Past[], r: Range, e: Exercise): string {
  if (a.kind === 'first') return 'First time. Fill in what you did and the app remembers it.';
  const last = past.at(-1)!.sets;
  switch (a.kind) {
    case 'up': return `Time to move up. You got ${repsText(most(last, 'reps'), e)} last time, past your range of ${rangeText(r)}. Go for ${goalText(a.kg, r.low, e)}.`;
    case 'back': return `Two sessions in a row under ${repsText(r.low, e)}. Dropping back to ${goalText(a.kg, r.low, e)} could help you build up again.`;
    case 'bottom': return `You passed ${repsText(r.high, e)}. Get every set to at least ${r.low} and you move up to ${loadText(a.kg, e)}.`;
    case 'rep': return `Aim for ${repsText(a.reps, e)} on set ${a.set + 1}. You got ${last[a.set].reps} last time.`;
  }
}
/** The same advice, short, for the Progress page. */
export function nextText(a: Advice, r: Range, e: Exercise): string {
  switch (a.kind) {
    case 'first': return '';
    case 'up': return `Next time: move up to ${goalText(a.kg, r.low, e)}.`;
    case 'back': return `Next time: try dropping back to ${goalText(a.kg, r.low, e)}.`;
    default: return `Next time: ${repsText(a.reps, e)} on set ${a.set + 1}${loadText(a.sets[a.set].kg, e) && `, at ${loadText(a.sets[a.set].kg, e)}`}.`;
  }
}

/** How the ticked sets compare with everything before them. */
export function compare(sets: SetDone[], best: number, past: Past[], r: Range) {
  const before = past.at(-1)?.sets;
  const record = past.length ? Math.max(...past.map((p) => p.best)) : 0;
  const reps = (l: SetDone[]) => l.reduce((n, s) => n + s.reps, 0);
  return {
    newBest: past.length > 0 && best > record + 0.01,
    gain: best - record,
    moveUp: readyToMoveUp(sets, r),
    heavier: before && sets.length ? Math.max(0, least(sets, 'kg') - most(before, 'kg')) : 0,
    moreReps: before && sets.length && least(sets, 'kg') >= most(before, 'kg') ? Math.max(0, reps(sets) - reps(before)) : 0,
  };
}

// ---- progress label ----

export type Label = 'improving' | 'steady' | 'slipping' | 'early';
export const LABELS: Record<Label, { name: string; mark: string; colour: string }> = {
  improving: { name: 'Improving', mark: '▲', colour: '#8fb8ff' },
  steady: { name: 'Holding steady', mark: '■', colour: '#9db0d6' },
  slipping: { name: 'Slipping', mark: '▼', colour: '#ff9d7a' },
  early: { name: 'Too early to tell', mark: '·', colour: '#9db0d6' },
};

/** The best of the last 4 weeks against the best of the 4 weeks before. */
export function trend(past: Past[], r: Range, unit: Unit, now: Day): { label: Label; why: string } {
  const w = TUNING.labelWindow;
  const ago = (p: Past) => daysBetween(p.day, now);
  const recent = past.filter((p) => ago(p) < w);
  const before = past.filter((p) => ago(p) >= w && ago(p) < 2 * w);
  if (!recent.length && past.length) return { label: 'early', why: 'Not trained in the last 4 weeks.' };
  if (recent.length < 2 || !before.length) return { label: 'early', why: 'The label appears after a few weeks of sessions.' };
  if (belowRange(past, r)) return { label: 'slipping', why: 'Two sessions in a row under your range.' };
  const best = (l: Past[]) => Math.max(...l.map((p) => p.best));
  const heaviest = (l: Past[]) => Math.max(-1, ...l.flatMap((p) => p.sets.filter((s) => s.reps >= r.low).map((s) => s.kg)));
  const diff = best(recent) - best(before);
  const share = best(before) ? diff / best(before) : 0;
  const than = 'than in the 4 weeks before.';
  if (share >= TUNING.improving) return { label: 'improving', why: `Your best is ${withUnit(diff, unit)} higher ${than}` };
  const [a, b] = [heaviest(recent), heaviest(before)];
  if (b >= 0 && a > b) return { label: 'improving', why: `You moved up from ${kgText(b)} to ${kgText(a)} kg in the last 4 weeks.` };
  if (share <= TUNING.slipping) return { label: 'slipping', why: `Your best is ${withUnit(-diff, unit)} lower ${than}` };
  return { label: 'steady', why: 'Your best is about the same as in the 4 weeks before.' };
}

// ---- muscles ----

export type Load = Record<Muscle, number>;
export const noLoad = () => Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Load;
/** A set counts fully for the main muscle and half for the ones that help. */
export function addLoad(load: Load, e: Exercise, sets: number) {
  load[e.main] += sets;
  for (const m of e.helpers) load[m] += sets * TUNING.helperShare;
}

export interface Recovery {
  last: Day | null;
  /** Days until it is ready. 0 or less is fresh. */
  wait: number;
  state: 'fresh' | 'recovering' | 'trained';
}

export function recovery(sessions: Session[], activities: Activity[], find: (id: string) => Exercise | undefined, now: Day): Record<Muscle, Recovery> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, { last: null, wait: 0, state: 'fresh' }])) as Record<Muscle, Recovery>;
  const hit = (m: Muscle, day: Day, days: number) => {
    const r = out[m];
    if (!r.last || day > r.last) r.last = day;
    r.wait = Math.max(r.wait, days - daysBetween(day, now));
  };
  for (const s of sessions) {
    if (s.day > now) continue;
    const load = noLoad();
    for (const x of s.exercises) {
      const e = find(x.exercise);
      if (e) addLoad(load, e, x.sets.length);
    }
    for (const m of MUSCLES) if (load[m] > 0) hit(m, s.day, TUNING.recovery.find((r) => load[m] < r.under)!.days);
  }
  for (const a of activities) if (a.day <= now) for (const m of a.muscles) hit(m, a.day, TUNING.effortDays[a.effort] ?? 2);
  for (const r of Object.values(out)) r.state = r.wait <= 0 ? 'fresh' : r.last === now || r.wait >= 2 ? 'trained' : 'recovering';
  return out;
}

// ---- the split ----

/** How often each workout comes round in a week. */
export function perWeek(split: Split, id: string): number {
  return split.mode === 'week' ? split.week.filter((w) => w === id).length : split.times / split.workouts.length;
}
export function weeklyLoad(split: Split, find: (id: string) => Exercise | undefined): Load {
  const load = noLoad();
  for (const w of split.workouts) for (const p of w.exercises) {
    const e = find(p.exercise);
    if (e) addLoad(load, e, p.sets * perWeek(split, w.id));
  }
  return load;
}
export const weeklyGoal = (split: Split): number =>
  split.mode === 'order' ? split.times : Math.max(1, split.week.filter((id) => split.workouts.some((w) => w.id === id)).length);

/** The next workout, and the day it is planned for when the split has fixed weekdays. */
export function nextWorkout(split: Split, sessions: Session[], now: Day): { workout: Workout; day: Day } | null {
  if (!split.workouts.length) return null;
  if (split.mode === 'week') {
    for (let i = 0; i < 8; i++) {
      const day = addDays(now, i);
      const workout = split.workouts.find((w) => w.id === split.week[daysBetween(weekStart(day), day)]);
      if (workout && !(i === 0 && sessions.some((s) => s.day === now && s.workout === workout.id))) return { workout, day };
    }
    return null;
  }
  const last = inOrder(sessions).findLast((s) => split.workouts.some((w) => w.id === s.workout));
  const at = last ? split.workouts.findIndex((w) => w.id === last.workout) + 1 : 0;
  return { workout: split.workouts[at % split.workouts.length], day: now };
}

/**
 * The workout for the Today page, or nothing on a rest day. Fixed weekdays follow the plan. A split
 * in order has no set days, so the next one shows until the week's target is reached.
 * Any workout saved today counts, also when it isn't the planned one.
 */
export function scheduled(split: Split, sessions: Session[], days: DayMap, now: Day): { name: string; exercises: number; sets: number; done: boolean } | null {
  const planned = split.mode === 'week'
    ? split.workouts.find((w) => w.id === split.week[daysBetween(weekStart(now), now)])
    : daysTrained(days, weekStart(now), now) < weeklyGoal(split) ? nextWorkout(split, sessions, now)?.workout : undefined;
  const saved = inOrder(sessions).findLast((s) => s.day === now);
  if (saved && (planned || split.mode === 'order')) {
    return { name: saved.name, exercises: saved.exercises.length, sets: saved.exercises.reduce((n, e) => n + e.sets.length, 0), done: true };
  }
  if (!planned?.exercises.length) return null;
  return { name: planned.name, exercises: planned.exercises.length, sets: planned.exercises.reduce((n, e) => n + e.sets, 0), done: false };
}
export const inOrder = <T extends { day: Day; at: number }>(l: T[]): T[] => [...l].sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at);

// ---- consistency ----

export interface Trained {
  kind: Kind;
  text: string;
}
export type DayMap = Map<Day, Trained[]>;
export function trainedDays(sessions: Session[], activities: Activity[]): DayMap {
  const out: DayMap = new Map();
  const add = (day: Day, t: Trained) => out.set(day, [...(out.get(day) ?? []), t]);
  for (const s of inOrder(sessions)) add(s.day, { kind: 'weights', text: `${s.name} workout` });
  for (const a of inOrder(activities)) add(a.day, { kind: a.kind, text: `${a.name}, ${f1(a.minutes)} min` });
  return out;
}
export const daysTrained = (days: DayMap, monday: Day, now: Day) =>
  Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d <= now && days.has(d)).length;

/** Weeks in a row on target. The current week adds to it once reached, and never breaks it early. */
export function weekStreak(days: DayMap, goal: number, now: Day): number {
  let monday = weekStart(now);
  let n = daysTrained(days, monday, now) >= goal ? 1 : 0;
  while (daysTrained(days, (monday = addDays(monday, -7)), now) >= goal) n++;
  return n;
}
export const xp = (days: DayMap, now: Day): number => [...days.keys()].filter((d) => d <= now).length * TUNING.xpPerDay;

// ---- strength ranks ----

export type Table = 'men' | 'women';
/** How many times your body weight each rank starts at, from Silver to Titan. Bronze starts at 0. */
const CUTS: Record<Table, Record<string, number[]>> = {
  men: { 'bench-press': [0.5, 1, 1.25, 1.5, 2], squat: [0.75, 1.25, 1.75, 2.25, 2.75], deadlift: [1, 1.5, 2, 2.5, 3.25], 'overhead-press': [0.35, 0.55, 0.8, 1.05, 1.35] },
  women: { 'bench-press': [0.3, 0.5, 0.75, 1.1, 1.45], squat: [0.5, 0.75, 1.25, 1.75, 2.25], deadlift: [0.75, 1, 1.5, 2, 2.5], 'overhead-press': [0.2, 0.35, 0.5, 0.7, 0.95] },
};
export const RANKED = Object.keys(CUTS.men);

export interface Step {
  rank: number;
  name: string;
  at: number;
}
/** Every rank has steps III, II and I, except the last. */
export function ladder(lift: string, table: Table): Step[] {
  const cuts = [0, ...CUTS[table][lift]];
  return cuts.flatMap((at, rank) =>
    rank === cuts.length - 1
      ? [{ rank, name: RANKS[rank].name, at }]
      : ['III', 'II', 'I'].map((s, j) => ({ rank, name: `${RANKS[rank].name} ${s}`, at: at + ((cuts[rank + 1] - at) * j) / 3 })),
  );
}
export interface LiftRank {
  step: number;
  now: Step;
  next?: Step;
  percent: number;
  /** Kilos still missing for the next step. */
  toNext: number;
}
export function liftRank(lift: string, best: number, bodyWeight: number, table: Table): LiftRank {
  const steps = ladder(lift, table);
  const step = Math.max(0, steps.findLastIndex((s) => best >= s.at * bodyWeight - 1e-9));
  const [now, next] = [steps[step], steps[step + 1]];
  return {
    step, now, next,
    percent: next ? ((best / bodyWeight - now.at) / (next.at - now.at)) * 100 : 100,
    toNext: next ? Math.ceil((next.at * bodyWeight - best) * 10 - 1e-6) / 10 : 0,
  };
}
export const overallStep = (ranks: LiftRank[]) => Math.floor(ranks.reduce((n, r) => n + r.step, 0) / ranks.length);

// ---- unlock grid ----

export interface Square {
  kg: number;
  reps: number;
  state: 'locked' | 'next' | 'old' | 'fresh';
  day?: Day;
}
/** Kilos across, reps up. A square opens once a set had at least that weight and that many reps. */
export function unlockGrid(past: Past[], e: Exercise, r: Range, bodyWeight: number | null, now: Day): { cols: number[]; rows: number[]; squares: Square[] } {
  const sets = past.flatMap((p) => p.sets.map((s) => ({ ...s, day: p.day })));
  const kgs = sets.map((s) => s.kg);
  const size = e.type === 'time' ? 10 : 1;
  const top = Math.ceil(Math.max(12 * size, r.high + size) / size) * size;
  const rows = Array.from({ length: 12 }, (_, i) => top - i * size);
  const from = Math.max(e.type === 'weight' ? e.step : 0, Math.min(...kgs) - e.step);
  const to = Math.max(...kgs) + 2 * e.step;
  let step = e.step;
  while ((to - from) / step > 15) step *= 2;
  const cols: number[] = [];
  for (let kg = from; kg <= to + 0.01; kg += step) cols.push(Math.round(kg * 100) / 100);

  const unit = unitOf(e, bodyWeight);
  const best = Math.max(...past.map((p) => p.best));
  const load = (kg: number) => kg + (e.type === 'body' ? bodyWeight ?? 0 : 0);
  const heights = cols.map((kg) => Math.max(0, ...sets.filter((s) => s.kg >= kg - 0.01).map((s) => s.reps)));
  const untouched = heights.indexOf(0);
  const inside = (n: number) => Math.max(rows.at(-1)!, Math.min(top, n));
  const goals = cols.map((kg, c) => {
    if (c === untouched) return inside(unit === 'kg' ? Math.floor((best / load(kg) - 1) * 30) : Math.ceil(r.low / size) * size);
    if (!heights[c]) return 0;
    const next = Math.floor(heights[c] / size) * size + size;
    return unit !== 'kg' ? (c === untouched - 1 ? next : 0) : estimate(load(kg), next) >= best * 0.97 ? next : 0;
  });
  const squares = rows.flatMap((reps) => cols.map((kg, c): Square => {
    const day = sets.find((s) => s.kg >= kg - 0.01 && s.reps >= reps)?.day;
    if (!day) return { kg, reps, state: goals[c] === reps ? 'next' : 'locked' };
    return { kg, reps, day, state: daysBetween(day, now) <= 30 ? 'fresh' : 'old' };
  }));
  return { cols, rows, squares };
}

// ---- days in words ----

