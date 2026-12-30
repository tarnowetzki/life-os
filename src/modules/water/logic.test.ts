import { expect, test } from 'vitest';
import { full, litres, xp, type Drink } from './logic';

const now = '2026-12-30', d = (day: string, ml: number, i = 0): Drink => ({ id: `${day}${i}`, day, at: i, ml });
test('the glass and its XP', () => {
  const all = [d(now, 500), d(now, 750, 1), d('2026-12-29', 2500), d('2026-12-28', 1600)];
  expect(full(all, [], now)).toBe(0.625);
  expect(full(all, [], '2026-12-29')).toBe(1);
  expect(xp(all, [], now)).toBe(5);
  expect(xp(all, [{ day: '2026-12-30', ml: 1250 }], now)).toBe(10);
  expect([litres(1250), litres(1500), litres(2000)]).toEqual(['1.25 l', '1.5 l', '2.0 l']);
});
