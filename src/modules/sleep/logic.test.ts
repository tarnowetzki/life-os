import { expect, test } from 'vitest';
import { against, columns, goalOn, hours, onTime, slept, suggest, summary, xp, type Goal, type Night } from './logic';

const now = '2026-12-29';
const n = (day: string, bed: string, up: string, quality = 4): Night => ({ day, bed, up, quality });
const goals: Goal[] = [{ day: '2026-12-28', minutes: 450, bedtime: '00:10' }];

test('how long a night was', () => {
  expect(slept(n(now, '23:20', '07:05'))).toBe(465);
  expect(slept(n(now, '00:30', '07:00'))).toBe(390);
  expect(slept(n(now, '08:00', '16:00'))).toBe(480);
  expect([against(465, 480), against(480, 480), against(570, 480), against(420, 480)]).toEqual(['15 minutes short of your goal', 'Exactly your goal', '1 h 30 min over your goal', '1 hour short of your goal']);
});
test('a new goal leaves earlier nights alone, and midnight is no border', () => {
  expect(goalOn(goals, '2026-12-27')).toEqual({ minutes: 480, bedtime: '23:00' });
  expect(onTime(n(now, '23:45', '07:00'), goals)).toBe(true);
  expect(onTime(n(now, '00:40', '07:00'), goals)).toBe(true);
  expect(onTime(n(now, '00:41', '07:00'), goals)).toBe(false);
  expect(onTime(n('2026-12-27', '23:45', '07:00'), goals)).toBe(false);
  // 10 and 5, then 5 for being on time only, then nothing for a night still to come.
  expect(xp([n('2026-12-27', '23:00', '07:00'), n(now, '00:00', '07:00'), n('2026-12-30', '00:00', '09:00')], goals, now)).toBe(20);
});
test('starts from the night before, or from the goal', () => {
  expect(suggest([], [], now)).toEqual({ bed: '23:00', up: '07:00' });
  expect(suggest([n('2026-12-20', '22:00', '06:00'), n('2026-12-27', '23:30', '07:30'), n(now, '01:00', '09:00')], [], now)).toEqual({ bed: '23:30', up: '07:30' });
});
test('bars and totals', () => {
  const all = [n('2026-11-10', '23:00', '07:00', 2), n('2026-12-23', '00:00', '07:00', 1), n('2026-12-28', '23:00', '07:30', 5), n(now, '23:20', '07:05')];
  const week = columns(all, [], now, 'week');
  expect([week.length, week.at(-1)!.label, week.at(-1)!.bright, week.at(-2)!.bright, week.at(-3)!.from]).toEqual([7, 'Today', false, true, undefined]);
  expect([week[0].from, week[0].to]).toEqual([720, 1140]);
  expect(hours(week, '23:00')).toEqual({ from: 600, to: 1200, lines: [600, 720, 840, 960, 1080, 1200] });
  const year = columns(all, [], now, 'year');
  expect([year.length, year[10].text]).toEqual([12, 'November 2026: 8 h 0 min a night, usually 23:00 to 07:00']);
  expect(summary(all, [], now, 'week')).toEqual({ of: 3, average: 465, enough: 1, onTime: 2, quality: 'Good' });
  expect(summary([], [], now, 'week')).toBeNull();
});
