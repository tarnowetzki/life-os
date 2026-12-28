import { today as nowDay, type Day } from '../../core/dates';
import { newId, store } from '../../core/store';
import type { Write } from '../../core/backend';
import { doneDays, scheduleOn, type Check, type Habit, type Quit, type Schedule, type Slip } from './logic';

const MODULE = 'discipline';
/** Raise this when the shape of these records changes in a way older versions can't read. */
export const SCHEMA = 1;

const record = (kind: string, id: string, data: unknown): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const list = <T>(kind: string) => store.list<T>(MODULE, kind, SCHEMA);
const without = <T extends { id: string }>({ id: _, ...rest }: T) => rest;

export const habits = () => list<Habit>('habit').sort((a, b) => a.order - b.order);
export const quits = () => list<Quit>('quit').sort((a, b) => a.order - b.order);
export const slips = () => list<Slip>('slip');

/** The id is the habit plus the day, so ticking the same thing on two devices is one tick, not two. */
const checkId = (habit: string, day: Day) => `${habit}:${day}`;

let cached: { from: unknown; done: ReturnType<typeof doneDays> } | undefined;
export function done() {
  const checks = list<Check>('check');
  if (cached?.from !== checks) cached = { from: checks, done: doneDays(checks) };
  return cached.done;
}

export const setCheck = (habit: string, day: Day, isDone: boolean) =>
  store.save([record('check', checkId(habit, day), { habit, day, done: isDone })]);

const nextOrder = (all: { order: number }[]) => Math.max(0, ...all.map((x) => x.order)) + 1;

export function addHabit(name: string, schedule: Schedule) {
  const start = nowDay();
  const data = { name, start, order: nextOrder(habits()), schedules: [{ from: start, schedule }] };
  return store.save([record('habit', newId(), data)]);
}

export function editHabit(h: Habit, name: string, schedule: Schedule) {
  const now = nowDay();
  const same = JSON.stringify(scheduleOn(h, now)) === JSON.stringify(schedule);
  const schedules = same ? h.schedules : [...h.schedules.filter((s) => s.from !== now), { from: now, schedule }];
  return store.save([record('habit', h.id, { ...without(h), name, schedules })]);
}

export const archiveHabit = (h: Habit) => store.save([record('habit', h.id, { ...without(h), end: nowDay() })]);
export const bringBack = (h: Habit) => {
  // The time away becomes a gap that asks for nothing, instead of weeks of missed days.
  const now = nowDay();
  const schedule = scheduleOn(h, now);
  const { end, ...rest } = without(h);
  const pause = end && end < now ? [{ from: end, schedule: { type: 'days', days: [] } as Schedule }, { from: now, schedule }] : [];
  return store.save([record('habit', h.id, { ...rest, schedules: [...h.schedules, ...pause] })]);
};

export function deleteHabit(h: Habit) {
  const checks = list<Check>('check').filter((c) => c.habit === h.id);
  return store.save([record('habit', h.id, null), ...checks.map((c) => record('check', c.id, null))]);
}

export const addQuit = (name: string, start: Day) =>
  store.save([record('quit', newId(), { name, start, order: nextOrder(quits()) })]);
export const editQuit = (q: Quit, name: string, start: Day) =>
  store.save([record('quit', q.id, { ...without(q), name, start })]);
export const deleteQuit = (q: Quit) =>
  store.save([record('quit', q.id, null), ...slips().filter((s) => s.quit === q.id).map((s) => record('slip', s.id, null))]);
export const addSlip = (quit: string, day: Day, trigger: string) =>
  store.save([record('slip', newId(), { quit, day, ...(trigger ? { trigger } : {}) })]);
export const deleteSlip = (id: string) => store.save([record('slip', id, null)]);
