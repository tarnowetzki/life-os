import { expect, test } from 'vitest';
import { columns, goalOn, reachedIn, weekAverage, xp } from './logic';

const now = '2026-12-28';
const s = (day: string, steps: number) => ({ day, steps, kcal: 100 });
const goals = [{ day: '2026-12-25', steps: 8000 }];

test('a new goal leaves earlier days alone', () => {
  expect(goalOn([], now)).toBe(6000);
  expect(goalOn(goals, '2026-12-24')).toBe(6000);
  expect(goalOn(goals, '2026-12-25')).toBe(8000);
  const days = [s('2026-12-24', 7000), s('2026-12-26', 7000), s('2026-12-27', 8000)];
  expect(xp(days, goals, now)).toBe(20);
  expect(reachedIn([...days, s(now, 50)], goals, now, 30)).toEqual({ reached: 2, of: 3 });
  expect(reachedIn([...days, s(now, 9000)], goals, now, 30)).toEqual({ reached: 3, of: 4 });
});
test('the average leaves today and missing days out', () => {
  expect(weekAverage([s('2026-12-20', 90000), s('2026-12-21', 4000), s('2026-12-27', 6000), s(now, 10)], now)).toBe(5000);
  expect(weekAverage([s(now, 10)], now)).toBeNull();
});
test('bars for each range', () => {
  const days = [s('2026-01-10', 5000), s('2026-12-01', 4000), s('2026-12-27', 9000), s(now, 310)];
  const week = columns(days, [], now, 'week');
  expect([week.length, week.at(-1)!.label, week.at(-1)!.value, week.at(-2)!.bright, week[0].value]).toEqual([7, 'Today', 310, true, null]);
  expect(columns(days, [], now, 'month')).toHaveLength(30);
  const year = columns(days, [], now, 'year');
  expect([year.length, year[0].key, year[0].value, year.at(-1)!.key, year.at(-1)!.value]).toEqual([12, '2026-01', 5000, '2026-12', 6500]);
  expect(columns(days, [], '2027-01-31', 'year').map((c) => c.key)).toContain('2026-02');
});
