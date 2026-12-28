import { expect, test } from 'vitest';
import { addDays } from '../../core/dates';
import { lateSleep, left, menu, span, total, usual, type Drink } from './caffeine';

const now = '2026-12-29';
const d = (time: string, mg: number, day = now, name = 'Coffee'): Drink => ({ day, time, name, mg });

test('caffeine rises, halves in five hours and carries over midnight', () => {
  const all = [d('08:00', 100)];
  expect([480, 525, 825, 1125].map((m) => Math.round(left(all, now, m)))).toEqual([0, 100, 50, 25]);
  expect(Math.round(left([d('23:15', 100, addDays(now, -1))], now, 300))).toBe(50);
  expect(total([...all, d('10:00', 50), d('10:00', 50, '2026-12-28')], now)).toBe(150);
});
test('the day average, and the last amount of each drink', () => {
  expect([usual([{ day: now, time: '08:00', energy: 2 }, { day: now, time: '12:00', energy: 5 }], now), usual([], now)]).toEqual([4, 0]);
  const m = menu([d('08:00', 120), d('07:00', 90), d('09:00', 70, now, 'Matcha'), d('09:00', 70, '2026-01-01', 'Old tea')], now);
  expect([m.length, m[0], m[6]]).toEqual([7, { name: 'Coffee', mg: 120 }, { name: 'Matcha', mg: 70 }]);
});
test('the chart makes room for early entries and late bedtimes', () => {
  expect(span([], '23:00')).toEqual({ from: 360, to: 1440, bed: 1380, lines: [360, 540, 720, 900, 1080, 1260, 1440] });
  expect(span([{ time: '04:40' }], '00:45')).toMatchObject({ from: 240, to: 1560, bed: 1485 });
  expect(span([], null).bed).toBeNull();
});
test('late caffeine next to other nights', () => {
  const night = (ago: number, slept: number) => ({ day: addDays(now, -ago), bed: '23:00', up: '07:00', slept });
  const nights = Array.from({ length: 10 }, (_, i) => night(i, i < 5 ? 360 : 450));
  const drinks = nights.map((n, i) => d(i < 5 ? '16:00' : '15:59', 80, addDays(n.day, -1)));
  expect(lateSleep(drinks, [], nights)?.sides.map((s) => s.value)).toEqual([360, 450]);
  // Evenings with nothing logged say nothing.
  expect(lateSleep(drinks.slice(0, 9), [], nights)).toBeNull();
  // After midnight still belongs to that evening, but not after going to bed.
  const lateNight = nights.map((n) => ({ ...n, bed: '01:00' }));
  expect(lateSleep(drinks.map((x, i) => (i < 5 ? { ...x, day: addDays(x.day, 1), time: '00:30' } : x)), nights.map((n) => ({ day: addDays(n.day, -1), time: '12:00', energy: 3 })), lateNight)?.sides.map((s) => s.value)).toEqual([360, 450]);
});
