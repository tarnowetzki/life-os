import { expect, test } from 'vitest';
import { pad } from './pad';

/** Fingers push, then the touchpad rolls on. `gap` says how long after the step before each one comes. */
function run(pushes: { dir: number; roll: number; wait?: number; fast?: number }[], gap: (i: number) => number = () => 8) {
  const p = pad(), out: number[] = [];
  let t = 1000, i = 0;
  const step = (x: number, y = 0) => { t += gap(i++); const r = p.step(x, y, t); if (r?.is === 'turn') out.push(r.by); };
  for (const { dir, roll, wait = 0, fast = 26 } of pushes) {
    for (const k of [0.3, 0.6, 1, 1.2, 1.2, 1.1, 1, 1, 1]) step(dir * fast * k);
    for (let n = 0, d = fast; n < roll && d > 0.5; n++, d *= 0.93) step(dir * d);
    t += wait;
  }
  return out;
}
const uneven = (i: number) => [3, 14, 8, 5, 22, 7, 2, 11, 16, 6][i % 10];

test('a swipe turns one page, however long it rolls', () => {
  for (const gap of [() => 8, () => 16, uneven]) for (const fast of [14, 26, 60, 120]) expect(run([{ dir: 1, roll: 90, fast }], gap)).toEqual([1]);
});
test('the next swipe counts while the last one still rolls', () => {
  const many = Array.from({ length: 8 }, () => ({ dir: 1, roll: 22 }));
  for (const gap of [() => 8, uneven]) expect(run(many, gap)).toEqual(Array(8).fill(1));
  expect(run([{ dir: 1, roll: 25 }, { dir: -1, roll: 25 }, { dir: 1, roll: 25 }])).toEqual([1, -1, 1]);
});
test('steps that pile up while the page was busy are no new swipe', () => {
  const p = pad();
  let t = 0, turns = 0;
  const step = (x: number, ms: number) => { t += ms; if (p.step(x, 0, t)?.is === 'turn') turns++; };
  for (let i = 0; i < 6; i++) step(26, 8);
  for (let i = 0; i < 12; i++) step(24 * 0.93 ** i, 8);
  step(150, 110);
  for (let i = 0; i < 40; i++) step(7 * 0.93 ** i, 8);
  expect(turns).toBe(1);
});
test('scrolling down is never a swipe, a small push only pulls', () => {
  const p = pad();
  const all = Array.from({ length: 60 }, (_, i) => p.step(6, 25, i * 8));
  expect(all.some((r) => r?.is === 'turn' || r?.is === 'pull')).toBe(false);
  p.rest();
  expect(p.step(20, 0, 2000)).toEqual({ is: 'pull', x: -20 });
});
test('a real recording with the page held up halfway is one swipe', () => {
  const gaps = [0, 13, 16, 31, 15, 31, 124, 31, 30, 31, 16, 30, 31, 15, 15, 17, 30, 16, 15, 15, 31, 14, 16, 15, 31, 15, 16, 15];
  const p = pad();
  let t = 5000, turns = 0;
  gaps.forEach((g, i) => { t += g; if (p.step(i < 9 ? 26 : 26 * 0.93 ** (i - 8), 0, t)?.is === 'turn') turns++; });
  expect(turns).toBe(1);
});
