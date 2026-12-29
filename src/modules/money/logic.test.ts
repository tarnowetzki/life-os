import { expect, test } from 'vitest';
import { addMonths, allCategories, canFinish, cents, euro, FIRST, goalIn, lastDay, rows, scale, totals, typed, waiting, xp, year, type Entry, type Goal, type Repeat } from './logic';

let n = 0;
const e = (day: string, side: Entry['side'], amount: number, more: Partial<Entry> = {}): Entry => ({ id: `e${n++}`, day, at: n, side, category: `${side}-other`, cents: amount, note: '', ...more });

test('reads amounts the way people type them', () => {
  expect(['1850', '1,850', '1.850', '1,850.50', '1.850,5', '42.50', '42,5', '.5', '0', '12.', '€ 7'].map(cents)).toEqual([185000, 185000, 185000, 185050, 185050, 4250, 4250, 50, 0, 1200, 700]);
  expect(['', '.', '1.2.3', '1,85,0', '12345678901', 'a'].map(cents)).toEqual([null, null, null, null, null, null]);
  expect([euro(210000), euro(30250), euro(-5000), typed(4250), typed(65000)]).toEqual(['€2,100', '€302.50', '-€50', '42.50', '650']);
  expect(['1850', '42.50'].map((t) => typed(cents(t)!))).toEqual(['1850', '42.50']);
});
test('months', () => {
  expect([addMonths('2026-12', 1), addMonths('2026-01', -1), lastDay('2028-02')]).toEqual(['2027-01', '2025-12', '2028-02-29']);
  expect([canFinish('2026-12', '2026-12-28'), canFinish('2026-12', '2026-12-29'), canFinish('2026-11', '2026-12-02'), canFinish('2027-01', '2026-12-31')]).toEqual([false, true, true, false]);
});
test('totals and categories', () => {
  const all = [e('2026-12-01', 'in', 200000), e('2026-12-31', 'out', 150010), e('2026-12-05', 'out', 5, { category: 'out-rent' }), e('2026-12-09', 'invested', 30000), e('2026-11-30', 'out', 999), e('2026-12-01', 'out', 0, { skipped: true })];
  expect(totals(all, '2026-12')).toEqual({ in: 200000, out: 150015, invested: 30000, left: 19985, any: true });
  expect(totals([all[5]], '2026-12').any).toBe(false);
  const changed = allCategories([{ ...FIRST.find((c) => c.id === 'out-rent')!, gone: true }, { id: 'out-clothing', side: 'out', name: 'Clothes', at: 4, gone: true }, { id: 'x', side: 'out', name: 'Pets', at: 99 }]);
  expect(rows(all, changed, 'out', '2026-12').map((r) => r.category.name)).toEqual(['Rent', 'Utilities', 'Groceries', 'Transport', 'Discretionary', 'Other', 'Pets']);
  expect(rows(all, changed, 'out', '2026-11').map((r) => r.category.name)).not.toContain('Rent');
  expect(rows([e('2026-12-01', 'in', 5, { category: 'lost' })], changed, 'in', '2026-12').at(-1)!.cents).toBe(5);
});
test('repeating amounts come back until confirmed, skipped or stopped', () => {
  const r: Repeat = { id: 'r', side: 'out', category: 'out-rent', cents: 65000, note: '', from: '2026-11', until: '2027-01' };
  const all = [e('2026-11-01', 'out', 65000, { repeat: 'r' })];
  expect(['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map((m) => waiting([r], all, m).length)).toEqual([0, 0, 1, 1, 0]);
  expect(waiting([r], [...all, e('2026-12-01', 'out', 0, { repeat: 'r', skipped: true })], '2026-12')).toEqual([]);
});
test('goals and XP', () => {
  const goals: Goal[] = [{ month: '2026-11', kind: 'invest', cents: 25000 }, { month: '2026-12', kind: 'left', cents: 10000 }];
  const all = [e('2026-10-01', 'in', 1), e('2026-11-01', 'invested', 25000), e('2026-12-01', 'in', 9999)];
  expect([goalIn(goals, '2026-10'), goalIn(goals, '2027-03')?.kind]).toEqual([undefined, 'left']);
  // October 20, November 20 and 30, December 20 without its goal, September empty, January still to come.
  expect(xp(all, goals, ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01'], '2026-12-31')).toBe(90);
  const y = year(all, goals, 2026, '2026-11-15');
  expect([y[10].reached, y[11].later, y[9].goal]).toEqual([true, true, undefined]);
});
test('chart lines', () => {
  expect(scale(230000)).toEqual({ max: 300000, lines: [100000, 200000, 300000] });
  for (const h of [0, 1, 9999, 45600, 990000, 1e9]) { const s = scale(h); expect(s.max).toBeGreaterThanOrEqual(h); expect(s.lines.length).toBeLessThanOrEqual(4); }
});
