import { expect, test } from 'vitest';
import { at, clashes, focusLength, on, type Block } from './logic';

const b = (id: string, from: string, minutes: number, more: Partial<Block> = {}): Block => ({ id, name: id, from, minutes, days: [1, 2, 3, 4, 5], ...more });
// 30 December 2026 is a Wednesday.
const all = [b('lunch', '12:30', 45), b('work', '09:00', 180), b('gym', '18:00', 90, { days: [1, 3] }), b('dentist', '10:00', 30, { days: undefined, day: '2026-12-30' })];

test('the day in order', () => {
  expect(on(all, '2026-12-30').map((x) => x.id)).toEqual(['work', 'dentist', 'lunch', 'gym']);
  expect(on(all, '2026-12-31').map((x) => x.id)).toEqual(['work', 'lunch']);
  expect(on([b('work', '09:00', 60, { not: ['2026-12-31'] })], '2026-12-31')).toEqual([]);
});
test('what is on now and what comes next', () => {
  const day = on(all, '2026-12-30');
  expect(at(day, 9 * 60 + 30)).toMatchObject({ current: { id: 'work' }, left: 150, next: { id: 'dentist' }, until: 30 });
  expect(at(day, 10 * 60 + 10)).toMatchObject({ current: { id: 'dentist' }, left: 20 });
  expect(at(day, 12 * 60)).toMatchObject({ current: undefined, left: 0, next: { id: 'lunch' } });
  expect(at(day, 20 * 60).next).toBeUndefined();
});
test('overlaps and focus length', () => {
  expect(clashes(on(all, '2026-12-30'), all[3]).map((x) => x.id)).toEqual(['work']);
  expect(focusLength(all[1], 11 * 60 + 20)).toBe(40);
  expect(focusLength(all[1], 11 * 60 + 59)).toBe(5);
});
