import { describe, expect, it } from 'vitest';
import { addDays } from '../../core/dates';
import list from './exercises.json';
import {
  advise, adviceText, bestOf, compare, daysTrained, estimate, ladder, liftRank, MUSCLES, nextWorkout, RANKED, recovery, scheduled, setsText, startSets, trainedDays, trend, unlockGrid, weeklyGoal, weeklyLoad, weekStreak, xp,
  type Activity, type Exercise, type Past, type Session, type Split,
} from './logic';

const NOW = '2026-12-27'; // a Sunday
const all = list as Exercise[];
const find = (id: string) => all.find((e) => e.id === id);
const bench = find('bench-press')!;
const range = { low: 8, high: 10 };
const past = (kg: number, reps: number[], ago = 3, e = bench): Past => {
  const sets = reps.map((r) => ({ kg, reps: r }));
  return { day: addDays(NOW, -ago), sets, best: bestOf(sets, e, 78) };
};
const session = (workout: string, ago: number, ex: [string, number][] = [['bench-press', 3]], at = 0): Session => ({
  id: `${workout}${ago}`, day: addDays(NOW, -ago), at, workout, name: workout,
  exercises: ex.map(([exercise, n]) => ({ exercise, low: 8, high: 10, sets: Array.from({ length: n }, () => ({ kg: 60, reps: 8 })) })),
});

describe('the exercise list', () => {
  it('is complete and consistent', () => {
    expect(all).toHaveLength(147);
    expect(new Set(all.map((e) => e.id)).size).toBe(147);
    for (const e of all) for (const m of [e.main, ...e.helpers]) expect(MUSCLES).toContain(m);
    for (const id of RANKED) expect(find(id)?.type).toBe('weight');
  });
});

describe('moving up in weight', () => {
  const two = (a: Past, b: Past) => advise([b, a], range, bench);
  const any = past(60, [8, 8, 8], 8);
  it.each([
    [[9, 9, 8], { kind: 'rep', set: 2, reps: 9 }],
    [[10, 10, 10], { kind: 'rep', set: 0, reps: 11 }],
    [[11, 9, 8], { kind: 'up', kg: 62.5, sets: [{ kg: 62.5, reps: 8 }, { kg: 62.5, reps: 8 }, { kg: 62.5, reps: 8 }] }],
    [[11, 9, 7], { kind: 'bottom', kg: 62.5, set: 2, reps: 8 }],
  ])('after 60 kg for %j', (reps, want) => expect(two(past(60, reps), any)).toMatchObject(want));
  it('suggests dropping back after two sessions under the range', () => {
    expect(two(past(60, [7, 7, 6]), past(60, [7, 6, 6], 8))).toMatchObject({ kind: 'back', kg: 57.5, sets: [{ kg: 57.5, reps: 8 }, {}, {}] });
    expect(two(past(60, [7, 7, 6]), past(60, [8, 7, 7], 8))).toMatchObject({ kind: 'rep', set: 2, reps: 7 });
    expect(two(past(57.5, [7, 7, 7]), past(60, [7, 6, 6], 8))).toMatchObject({ kind: 'rep', set: 0, reps: 8 });
  });
  it('never drops below nothing', () => {
    const low = past(2.5, [5, 5, 5]);
    expect(advise([low, low], range, bench).kind).toBe('rep');
    const pull = find('pull-up')!;
    expect(advise([past(1, [3], 8, pull), past(1, [3], 3, pull)], { low: 6, high: 10 }, pull)).toMatchObject({ kind: 'back', kg: 0 });
    expect(advise([past(0, [3], 8, pull), past(0, [3], 3, pull)], { low: 6, high: 10 }, pull).kind).toBe('rep');
  });
  it('fills in the boxes', () => {
    const plan = { exercise: 'bench-press', sets: 4, ...range };
    expect(startSets([], plan, bench)[0]).toEqual({ kg: '', reps: '8', ok: false });
    expect(startSets([past(60, [9, 9, 8])], plan, bench).map((s) => s.reps)).toEqual(['9', '9', '8', '8']);
    expect(startSets([past(61.25, [11, 9, 9])], plan, { ...bench, step: 1.25 })[3]).toMatchObject({ kg: '62.5', reps: '8' });
    // Dropping back is only a suggestion, so the boxes keep last time's numbers.
    const under = past(60, [7, 7, 6]);
    expect(startSets([under, under], plan, bench)[0]).toMatchObject({ kg: '60', reps: '7' });
  });
});

describe('progress label', () => {
  const label = (...p: Past[]) => trend(p, range, 'kg', NOW).label;
  it('waits until there is enough to compare', () => {
    expect(label()).toBe('early');
    expect(label(past(60, [9], 40), past(60, [9], 2))).toBe('early');
    expect(label(past(60, [9], 10), past(60, [9], 2))).toBe('early');
    expect(trend([past(60, [9], 40)], range, 'kg', NOW).why).toBe('Not trained in the last 4 weeks.');
  });
  it('sees improving, steady and slipping', () => {
    const old = past(60, [10, 10], 40);
    expect(label(old, past(60, [10, 10], 9), past(60, [11, 10], 2))).toBe('improving');
    expect(label(old, past(60, [10, 10], 9), past(60, [10, 10], 2))).toBe('steady');
    expect(label(old, past(60, [8, 8], 9), past(60, [8, 8], 2))).toBe('slipping');
    // A dip in the estimate right after moving up is still progress.
    expect(label(old, past(62.5, [8, 8], 9), past(62.5, [8, 8], 2))).toBe('improving');
    // Two sessions under the range win over a higher best.
    expect(label(old, past(80, [7, 7], 9), past(80, [7, 6], 2))).toBe('slipping');
  });
});

describe('estimates and text', () => {
  it('works for weights, body weight and time', () => {
    expect(estimate(60, 1)).toBe(60);
    expect(estimate(60, 10)).toBe(80);
    const pull = find('pull-up')!;
    expect(bestOf([{ kg: 2, reps: 15 }], pull, 78)).toBe(120);
    expect(bestOf([{ kg: 0, reps: 9 }], pull, null)).toBe(9);
    expect(bestOf([{ kg: 0, reps: 45 }, { kg: 5, reps: 30 }], find('plank')!, 78)).toBe(45);
    expect(setsText([{ kg: 60, reps: 10 }, { kg: 60, reps: 9 }], bench)).toBe('60 kg × 10, 9');
    expect(setsText([{ kg: 60, reps: 10 }, { kg: 62.5, reps: 8 }], bench)).toBe('60 kg × 10, 62.5 kg × 8');
    expect(setsText([{ kg: 0, reps: 10 }, { kg: 0, reps: 9 }], pull)).toBe('10, 9 reps');
    expect(setsText([{ kg: 10, reps: 6 }], pull)).toBe('+10 kg × 6');
    expect(setsText([{ kg: 0, reps: 60 }, { kg: 0, reps: 45 }], find('plank')!)).toBe('60, 45 s');
    expect(setsText([{ kg: 10, reps: 30 }], find('plank')!)).toBe('+10 kg × 30 s');
  });
});

describe('recovery', () => {
  const act = (ago: number, effort: number): Activity => ({ id: 'a', day: addDays(NOW, -ago), at: 0, kind: 'cardio', name: 'Run', minutes: 30, effort, muscles: ['calves'] });
  it('depends on sets, effort and days', () => {
    const r = recovery([session('a', 1, [['bench-press', 3]])], [act(1, 2)], find, NOW);
    expect(r.chest).toMatchObject({ wait: 1, state: 'recovering' }); // 3 sets, 2 days
    expect(r.triceps).toMatchObject({ wait: 0, state: 'fresh', last: addDays(NOW, -1) }); // 1.5 sets, 1 day
    expect(r.calves).toMatchObject({ wait: 2, state: 'trained' });
    expect(r.core).toMatchObject({ last: null, state: 'fresh' });
    expect(recovery([session('a', 0, [['bench-press', 7]])], [], find, NOW).chest.wait).toBe(3);
    expect(recovery([], [act(0, 0)], find, NOW).calves.state).toBe('trained');
  });
});

describe('the split', () => {
  const w = (id: string) => ({ id, name: id, exercises: [{ exercise: 'bench-press', sets: 3, ...range }] });
  const split: Split = { preset: 'x', mode: 'order', times: 4, week: ['a', 'b', null, 'a', null, null, null], workouts: [w('a'), w('b')] };
  it('follows the last finished workout', () => {
    expect(nextWorkout(split, [], NOW)?.workout.id).toBe('a');
    expect(nextWorkout(split, [session('b', 9), session('a', 2)], NOW)?.workout.id).toBe('b');
    expect(nextWorkout(split, [session('a', 0, [], 1), session('b', 0, [], 2)], NOW)?.workout.id).toBe('a');
    expect(nextWorkout(split, [session('a', 3), session('removed', 1)], NOW)?.workout.id).toBe('b');
  });
  it('follows fixed weekdays', () => {
    const fixed: Split = { ...split, mode: 'week' };
    expect(nextWorkout(fixed, [], NOW)).toMatchObject({ workout: { id: 'a' }, day: '2026-12-28' });
    expect(nextWorkout(fixed, [{ ...session('a', 0), day: '2026-12-28' }], '2026-12-28')).toMatchObject({ workout: { id: 'b' }, day: '2026-12-29' });
    expect(nextWorkout({ ...fixed, week: Array(7).fill(null) }, [], NOW)).toBeNull();
    expect(weeklyGoal(fixed)).toBe(3);
    expect(weeklyLoad(fixed, find)).toMatchObject({ chest: 9, triceps: 4.5, core: 0 });
    expect(weeklyLoad(split, find).chest).toBe(12);
  });
});

describe('the workout on the Today page', () => {
  const w = (id: string) => ({ id, name: id, exercises: [{ exercise: 'bench-press', sets: 3, ...range }] });
  const order: Split = { preset: 'x', mode: 'order', times: 2, week: Array(7).fill(null), workouts: [w('a'), w('b')] };
  const show = (split: Split, s: Session[], day = NOW) => scheduled(split, s, trainedDays(s, []), day);
  it('follows fixed weekdays and stays away on rest days', () => {
    const fixed: Split = { ...order, mode: 'week', week: ['a', null, null, null, null, null, 'b'] };
    expect(show(fixed, [])).toMatchObject({ name: 'b', exercises: 1, sets: 3, done: false });
    expect(show(fixed, [], '2026-12-26')).toBeNull();
    expect(show(fixed, [session('b', 0)])).toMatchObject({ name: 'b', done: true });
    expect(show(fixed, [session('a', 0)])).toMatchObject({ name: 'a', done: true });
  });
  it('shows the next one in order until the target of the week is reached', () => {
    expect(show(order, [])).toMatchObject({ name: 'a', done: false });
    expect(show(order, [session('a', 2)])).toMatchObject({ name: 'b', done: false });
    expect(show(order, [session('a', 2), session('b', 1)])).toBeNull();
    // The one that reaches the target stays, ticked, for the rest of that day.
    expect(show(order, [session('a', 2), session('b', 0)])).toMatchObject({ name: 'b', done: true });
    expect(show(order, [session('a', 7), session('b', 8)])).toMatchObject({ name: 'b', done: false });
  });
  it('stays away while a workout has no exercises', () => {
    expect(show({ ...order, workouts: [{ id: 'a', name: 'a', exercises: [] }] }, [])).toBeNull();
  });
});

describe('consistency', () => {
  it('counts days once and forgives the week in progress', () => {
    const s = [0, 6, 7, 8, 14, 15].map((ago) => session('a', ago));
    const days = trainedDays([...s, session('b', 0)], []);
    expect(daysTrained(days, '2026-12-21', NOW)).toBe(2);
    expect(weekStreak(days, 2, NOW)).toBe(3);
    expect(weekStreak(days, 3, NOW)).toBe(0);
    expect(weekStreak(trainedDays(s.slice(1), []), 2, NOW)).toBe(2);
    expect(xp(days, NOW)).toBe(6 * 80);
  });
});

describe('strength ranks', () => {
  it('has three steps in every rank but the last', () => {
    const steps = ladder('bench-press', 'men');
    expect(steps).toHaveLength(16);
    expect(steps[0]).toMatchObject({ name: 'Bronze III', at: 0 });
    expect(steps[15]).toMatchObject({ name: 'Titan', at: 2 });
    const r = liftRank('bench-press', 99.1, 78, 'men');
    expect(r.now.name).toBe('Platinum III');
    expect(r.next!.name).toBe('Platinum II');
    expect(r.toNext).toBe(4.9);
    expect(liftRank('bench-press', 156, 78, 'men')).toMatchObject({ now: { name: 'Titan' }, percent: 100, toNext: 0 });
    expect(liftRank('squat', 0, 78, 'women').now.name).toBe('Bronze III');
  });
});

describe('advice in words', () => {
  const say = (p: Past[], r = range, e = bench) => adviceText(advise(p, r, e), p, r, e);
  it('reads the way the design does', () => {
    expect(say([past(72.5, [11, 9, 9])])).toBe('Time to move up. You got 11 reps last time, past your range of 8 to 10. Go for 75 kg × 8.');
    expect(say([past(60, [9, 9, 8])])).toBe('Aim for 9 reps on set 3. You got 8 last time.');
    expect(say([past(60, [11, 9, 7])])).toBe('You passed 10 reps. Get every set to at least 8 and you move up to 62.5 kg.');
    const pull = find('pull-up')!;
    const p = past(2.5, [3], 3, pull);
    expect(say([p, p], { low: 6, high: 10 }, pull)).toContain('your own weight × 6');
    const plank = find('plank')!;
    expect(say([past(0, [45, 40], 3, plank)], { low: 30, high: 60 }, plank)).toBe('Aim for 45 seconds on set 2. You got 40 last time.');
  });
  it('spots what got better', () => {
    const old = [past(60, [9, 9, 8])];
    const of = (kg: number, reps: number[]) => { const p = past(kg, reps, 0); return compare(p.sets, p.best, old, range); };
    expect(of(60, [9, 9, 9])).toMatchObject({ newBest: false, moveUp: false, heavier: 0, moreReps: 1 });
    expect(of(60, [11, 9, 9])).toMatchObject({ newBest: true, moveUp: true, moreReps: 3 });
    expect(of(62.5, [6])).toMatchObject({ newBest: false, heavier: 2.5, moreReps: 0 });
    expect(compare([{ kg: 60, reps: 8 }], 76, [], range)).toMatchObject({ newBest: false, heavier: 0, moreReps: 0 });
  });
});

describe('unlock grid', () => {
  it('opens squares and marks what comes next', () => {
    const g = unlockGrid([past(60, [10], 60), past(62.5, [8], 3)], bench, range, 78, NOW);
    expect(g.cols).toEqual([57.5, 60, 62.5, 65, 67.5]);
    const at = (kg: number, reps: number) => g.squares.find((s) => s.kg === kg && s.reps === reps)!.state;
    expect([at(60, 10), at(62.5, 8), at(62.5, 9), at(60, 11), at(65, 6), at(65, 12)]).toEqual(['old', 'fresh', 'next', 'next', 'next', 'locked']);
  });
  it('works without weights and with seconds', () => {
    const push = find('push-up')!;
    const a = unlockGrid([past(0, [12], 3, push)], push, { low: 10, high: 15 }, null, NOW);
    expect(a.cols[0]).toBe(0);
    expect(a.rows[0]).toBe(16);
    expect(a.squares.filter((s) => s.state === 'next')).toMatchObject([{ kg: 0, reps: 13 }, { kg: 2.5, reps: 10 }]);
    const plank = find('plank')!;
    expect(unlockGrid([past(0, [45], 3, plank)], plank, { low: 30, high: 60 }, 78, NOW).squares.filter((s) => s.state === 'next')).toMatchObject([{ kg: 0, reps: 50 }, { kg: 2.5, reps: 30 }]);
  });
});
