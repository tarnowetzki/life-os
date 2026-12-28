import { expect, test } from 'vitest';
import list from './plain-foods.json';
import { addsUp, columns, compare, find, fromOff, inGrams, isCode, mealAt, onePortion, recent, summary, total, xp, type Entry, type Goal } from './logic';

const now = '2026-12-28';
let at = 0;
const e = (day: string, kcal: number, protein: number, more: Partial<Entry> = {}): Entry => ({ id: String(++at), at, day, meal: 'lunch', name: 'Food', kcal, protein, ...more });
const goals: Goal[] = [{ day: '2026-12-20', kcal: 2000, protein: 100 }, { day: '2026-12-27', kcal: 2500 }];

test('amounts and totals', () => {
  expect(inGrams({ kcal: 62, protein: 11, carbs: 4 }, 150)).toEqual({ kcal: 93, protein: 16.5, carbs: 6 });
  expect(total([e(now, 100, 0.1, { fat: 0.2 }), e(now, 50, 0.2)])).toEqual({ kcal: 150, protein: 0.3, carbs: 0, fat: 0.2 });
  const parts = [{ name: 'a', kcal: 400, protein: 20, carbs: 10, fat: 3 }, { name: 'b', kcal: 200, protein: 10, carbs: 30 }];
  expect(onePortion({ parts, portions: 4 }, 2)).toEqual({ kcal: 300, protein: 15, carbs: 20 });
});
test('XP for calories close to the target, once the day is over', () => {
  expect(xp([e('2026-12-19', 2000, 200)], goals, now)).toBe(0);
  expect(xp([e('2026-12-21', 1000, 50), e('2026-12-21', 800, 50)], goals, now)).toBe(15);
  expect(xp([e('2026-12-21', 1799, 50)], goals, now)).toBe(0);
  expect(xp([e('2026-12-21', 2201, 99)], goals, now)).toBe(0);
  expect(xp([e('2026-12-27', 2500, 300)], goals, now)).toBe(10);
  expect(xp([e(now, 2500, 300), e('2026-12-29', 2500, 300)], goals, now)).toBe(0);
  expect(xp([e('2026-12-26', 900, 120)], goals, '2026-12-26')).toBe(5);
});
test('the likely meal, and what was eaten lately', () => {
  expect([3, 8, 12, 16, 19, 23].map(mealAt)).toEqual(['snacks', 'breakfast', 'lunch', 'snacks', 'dinner', 'snacks']);
  const all = [e(now, 1, 1, { food: 'x', grams: 50 }), e(now, 850, 1, { name: 'Pizza' }), e(now, 2, 1, { food: 'x', grams: 80 }), e(now, 850, 1, { name: 'pizza' })];
  expect(recent(all).map((r) => r.grams ?? r.name)).toEqual(['pizza', 80]);
});
test('finding plain foods', () => {
  const foods = (list as unknown as unknown[][]).map((f) => ({ name: f[1] as string, everyday: !!f[7] }));
  const first = (t: string) => find(foods, t, 5).map((f) => f.name);
  for (const [typed, name] of [['banana', 'Banana'], ['eggs', 'Egg'], ['apple', 'Apple'], ['chicken breast', 'Chicken breast, raw'], ['rice', 'White rice, cooked'], ['mince', 'Beef mince, 5% fat, raw']])
    expect(first(typed), typed).toContain(name);
  expect(first('qqq')).toEqual([]);
  expect(find([{ name: 'Crème fraîche' }], 'creme', 5)).toHaveLength(1);
});
test('products from Open Food Facts', () => {
  const p = { code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero,Nutella', serving_quantity: '15', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: '30.9' } };
  expect(fromOff(p)).toEqual({ id: 'off-3017620422003', name: 'Nutella', brand: 'Ferrero', code: '3017620422003', from: 'off', unchecked: 'fine', kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9, portions: [{ name: 'serving', grams: 15 }] });
  expect(fromOff({ ...p, brands: ['xx:western-family'] })?.brand).toBe('western family');
  expect(fromOff({ ...p, nutriments: { 'energy-kj_100g': 418.4, proteins_100g: 1 } })).toMatchObject({ kcal: 100, protein: 1 });
  expect(fromOff({ ...p, nutriments: { proteins_100g: 1 } })).toBeNull();
  expect(fromOff({ ...p, nutriments: { 'energy-kcal_100g': 5390, proteins_100g: 1 } })).toBeNull();
  expect(fromOff({ ...p, product_name: '' })).toBeNull();
  expect(['3017620422003', '3017620422004', '96385074', '036000291452', '123'].map(isCode)).toEqual([true, false, true, true, false]);
});
test('values that do not fit together', () => {
  const fits = (kcal: number, protein: number, carbs: number, fat: number, more = {}) => addsUp({ nutriments: { 'energy-kcal_100g': kcal, proteins_100g: protein, carbohydrates_100g: carbs, fat_100g: fat, ...more } });
  expect(fits(539, 6.3, 57.5, 30.9)).toBe(true);
  expect(fits(53, 6.3, 57.5, 30.9, { sugars_100g: 56 })).toBe(false);
  expect(fits(539, 6.3, 5.7, 3)).toBe(false);
  expect(fits(185, 0, 74, 0, { sugars_100g: 0 })).toBe(true);
  expect(fits(160, 0, 66, 0, { polyols_100g: 65 })).toBe(true);
  expect(fits(83, 0.1, 2, 0, { alcohol_100g: 13 })).toBe(true);
  expect(fits(43, 0.5, 3.5, 0)).toBe(true);
  expect(addsUp({ nutriments: { 'energy-kcal_100g': 100, proteins_100g: 3 } })).toBe(true);
});
test('a product that differs from the ones like it', () => {
  const p = (code: string, name: string, kcal: number, brand = 'Skittles') => ({ id: code, code, name, brand, kcal, protein: 0, carbs: kcal / 4.5, fat: 4, from: 'off' as const });
  const others = [p('1', 'Skittles Crazy Sours', 397), p('2', 'Crazy Sours Skittles', 403), p('3', 'Skittles Crazy Sour', 396), p('4', 'Crazy Sours', 411), p('5', 'Skittles Fruits', 50)];
  const mine = p('9', 'skittles crazy sours', 144);
  expect(compare(mine, others)).toMatchObject({ usual: { kcal: 403 }, low: true });
  expect(compare({ ...mine, kcal: 380 }, others)).toBeNull();
  expect(compare(mine, others.slice(0, 2))).toBeNull();
  expect(compare(p('9', 'Cola Zero', 1, 'Fizz'), [p('1', 'Cola', 42, 'Fizz'), p('2', 'Cola', 42, 'Fizz'), p('3', 'Fizz Cola', 43, 'Fizz')])).toBeNull();
  expect(compare(mine, [p('1', 'Skittles Crazy Sours', 397), p('2', 'Skittles Crazy Sours', 200), p('3', 'Skittles Crazy Sours', 300)])).toBeNull();
});
test('the chart leaves today out of averages', () => {
  const all = [e('2026-12-26', 2100, 100), e('2026-12-27', 1500, 50), e(now, 300, 10)];
  const week = columns(all, goals, now, 'week');
  expect([week.length, week.at(-1)!.value, week.at(-3)!.bright, week.at(-2)!.bright, week[0].value]).toEqual([7, 300, true, false, null]);
  expect(summary(all, goals, now, 'week')).toEqual({ of: 2, close: 1, kcal: 1800, protein: 75 });
  expect(columns(all, goals, now, 'year').at(-1)!.value).toBe(1800);
  expect(summary([e(now, 1, 1)], goals, now, 'week')).toBeNull();
});
