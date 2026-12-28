import { expect, test } from 'vitest';
import { addDays } from '../../core/dates';
import { addTag, calendar, choices, onGoodDays, points, summary, together, xp, type CheckIn } from './logic';

const now = '2026-12-29';
const c = (ago: number, mood: number, energy = 3, stress = 2, tags: string[] = []): CheckIn => ({ day: addDays(now, -ago), mood, energy, stress, tags, note: '' });

test('a bad day earns as much as a good one', () => {
  expect(xp([c(0, 1), c(1, 5), c(-1, 5)], now)).toBe(10);
});
test('your own words are kept once', () => {
  expect(addTag('  friends ', choices([], now))).toBe('Friends');
  expect([addTag('new   puppy', []), addTag('   ', [])]).toEqual(['New puppy', null]);
  expect(choices([c(3, 4, 3, 2, ['Puppy', 'Rest']), c(300, 4, 3, 2, ['Old thing'])], now).slice(-2)).toEqual(['Rest', 'Puppy']);
});
test('chart, calendar and summary', () => {
  const all = [c(0, 4, 5, 1), c(2, 2, 2, 4), c(40, 1)];
  const week = points(all, now, 'week');
  expect([week.length, week[6].label, week[6].mood, week[5].mood, week[4].energy]).toEqual([7, 'Today', 4, undefined, 2]);
  expect(points(all, now, 'year')[11].text).toBe('December 2026: mood 3.0 and energy 3.5 out of 5, over 2 days');
  const cal = calendar(all, now);
  expect([cal[0].day, cal.length, cal.at(-1)!.mood]).toEqual(['2026-11-30', 30, 4]);
  expect(summary(all, now, 'week')).toBe('Usually good. Energy 3.5 and stress 2.5 out of 5.');
  expect(summary([], now, 'week')).toBeNull();
});
test('compares only with five days on each side', () => {
  const all = Array.from({ length: 10 }, (_, i) => c(i, i < 5 ? 5 : 3, i < 5 ? 4 : 2, 2, i < 3 ? ['Friends'] : ['Work']));
  const nights = new Map(all.map((x, i) => [x.day, i < 5 ? 420 : 419]));
  const trained = new Set(all.slice(0, 5).map((x) => x.day));
  expect(together(all, nights, null)).toEqual([{ title: 'Energy and sleep', sides: [{ name: '7 hours or more', value: 4 }, { name: 'Less than 7 hours', value: 2 }] }]);
  expect(together(all.slice(1), nights, null)).toEqual([]);
  // The days before the first training don't count.
  expect(together(all, null, trained)).toEqual([]);
  expect(together(all, null, new Set([...trained, addDays(now, -20)]))[0].sides.map((s) => s.value)).toEqual([5, 3]);
  expect(onGoodDays(all)).toEqual(['Friends', 'Work']);
  expect(onGoodDays(all.slice(0, 4))).toEqual([]);
});
