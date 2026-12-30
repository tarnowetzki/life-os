import { expect, test } from 'vitest';
import type { Entry } from './logic';
import { newBars, saved, tower } from './tower';

const e = (day: string, euros: number, more: Partial<Entry> = {}): Entry => ({ id: day, day, at: 0, side: 'invested', category: 'x', cents: euros * 100, note: '', ...more });
test('the tower', () => {
  const all = [e('2026-10-05', 400), e('2026-11-05', 700), e('2026-12-05', 1100), e('2026-12-06', 900, { side: 'in' }), e('2026-12-07', 500, { skipped: true })];
  expect(saved(all, 100_000, '2026-11')).toBe(210_000);
  expect(tower(saved(all, 100_000, '2026-12'))).toMatchObject({ size: 100_000, bars: 3 });
  expect(tower(320_000).part).toBeCloseTo(0.2);
  expect(newBars(all, 100_000, '2026-12')).toBe(1);
  expect(tower(-5)).toMatchObject({ bars: 0, part: 0 });
});
test('the bars grow instead of piling up forever', () => {
  expect(tower(4_000_000)).toMatchObject({ size: 100_000, bars: 40 });
  expect(tower(5_000_000)).toMatchObject({ size: 250_000, bars: 20 });
  expect(tower(15_000_000)).toMatchObject({ size: 500_000, bars: 30 });
  expect(tower(30_000_000)).toMatchObject({ size: 1_000_000, bars: 30 });
  expect(tower(900_000_000).bars).toBeLessThanOrEqual(40);
});
