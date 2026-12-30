import { expect, test } from 'vitest';
import { addDays } from '../core/dates';
import { estimate, follow, marks, next, planned, open, pace, part, timeLeft, tooFast, xp, type Goal } from './logic';

const now = '2026-12-30';
const goal = (id: string, done: (string | undefined)[], more: Partial<Goal> = {}): Goal => ({ id, name: id, at: 0, milestones: done.map((d, i) => ({ id: `${id}${i}`, name: `step ${i}`, done: d })), ...more });
const line = (perWeek: number, days = 35, every = 3) => Array.from({ length: Math.floor(days / every) + 1 }, (_, i) => ({ day: addDays(now, -i * every), kg: 78 - (perWeek * i * every) / 7 }));

test('progress and what comes next', () => {
  const g = goal('a', [now, undefined, undefined, undefined]);
  expect(part(g)).toBe(0.25);
  expect(next(g)?.name).toBe('step 1');
  expect(part(goal('b', []))).toBe(0);
  expect(open([goal('late', [], { at: 2 }), goal('soon', [], { by: '2027-01-05' }), goal('old', [], { done: now })]).map((x) => x.id)).toEqual(['soon', 'late']);
});
test('time left', () => {
  const left = (by: string) => timeLeft(goal('a', [], { by }), now);
  expect([left('2026-12-29'), left(now), left('2026-12-31'), left('2027-01-10'), left('2027-01-30'), left('2027-12-30')]).toEqual(['The date has passed', 'Today', '1 day left', '11 days left', '4 weeks left', '12 months left']);
});
test('XP has a daily limit and needs real steps', () => {
  expect(xp([goal('a', [now, now, now, now, now])], now)).toBe(30);
  expect(xp([goal('a', ['2026-12-29', now], { done: now })], now)).toBe(70);
  expect(xp([goal('empty', [], { done: now })], now)).toBe(0);
});
test('when a weight will be reached', () => {
  const up = line(0.25);
  expect(pace(up, now)).toBeCloseTo(0.25);
  expect(estimate(up, 78, { start: 76, kg: 80 }, now)).toMatchObject({ state: 'on', day: addDays(now, 56) });
  expect(planned(78, 80, 0.25, now)).toBe(addDays(now, 56));
  expect(planned(78, 120, 0.1, now)).toBeNull();
  expect(estimate(up, 78, { start: 78, kg: 75 }, now).state).toBe('away');
  expect(estimate(line(0), 78, { start: 78, kg: 75 }, now).state).toBe('still');
  expect(estimate(line(0.25, 9), 78, { start: 78, kg: 80 }, now).state).toBe('unknown');
  expect(estimate(line(0.06), 78, { start: 78, kg: 95 }, now).state).toBe('far');
  expect(estimate(up, 80.2, { start: 76, kg: 80 }, now).state).toBe('reached');
  expect(estimate(line(-0.5), 78, { start: 82, kg: 77 }, now)).toMatchObject({ state: 'on', day: addDays(now, 14) });
  expect(tooFast(-1, 78)).toBe(true);
});
test('a goal that follows entries ticks its own steps', () => {
  const link = { to: 'weight' as const, day: '2026-12-01', start: 82, target: 78 };
  expect(marks(link)).toEqual([81, 80, 79, 78]);
  expect(marks({ to: 'books', day: now, start: 0, target: 2 })).toEqual([1, 2]);
  const at = (day: string, value: number) => ({ day, value });
  const g = follow(goal('a', [], { link }), [at('2026-12-20', 79.5), at('2026-11-01', 70), at('2026-12-10', 80.9), at('2026-12-25', 81.5)], String);
  // What came before it was set doesn't count, and a step stays reached.
  expect(g.milestones.map((m) => m.done)).toEqual(['2026-12-10', '2026-12-20', undefined, undefined]);
  expect(g.done).toBeUndefined();
  expect(follow(goal('b', [], { link }), [at(now, 78)], String).done).toBe(now);
});
