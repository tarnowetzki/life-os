import { expect, test } from 'vitest';
import { change, trend } from './logic';

const now = '2026-12-28';

test('the weight line', () => {
  const w = (day: string, kg: number) => ({ day, kg });
  expect(trend([w(now, 80)], now)).toBe(80);
  expect(change([w(now, 80)])).toBeNull();
  expect(change([w('2026-11-30', 80), w(now, 80)])).toBe('About the same as four weeks ago.');
  expect(change([w('2026-11-30', 82), w(now, 80)])).toMatch(/^About 1\.\d kg less than four weeks ago\.$/);
});
