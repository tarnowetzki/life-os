import { expect, test } from 'vitest';
import { byLabel, clock, distractedPerHour, focused, hours, labels, left, over, pause, resume, share, targetOn, toFocus, xp, type Focus, type Timer } from './logic';

const MIN = 60_000, at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const timer = (more: Partial<Timer> = {}): Timer => ({ id: 't', start: at(30, 9), planned: 50, label: 'Thesis', paused: 0, distractions: [], ...more });
const focus = (d: number, h: number, minutes: number, more: Partial<Focus> = {}): Focus => ({ id: `${d}-${h}`, day: `2026-12-${d}`, start: at(d, h), minutes, planned: minutes, label: 'Thesis', distractions: [], ...more });

test('breaks do not count as focus', () => {
  let t = pause(timer(), at(30, 9, 20));
  expect(focused(t, at(30, 11))).toBe(20 * MIN);
  t = resume(t, at(30, 9, 50));
  expect(t.pausedAt).toBeUndefined();
  expect(left(t, at(30, 10))).toBe(20 * MIN);
  expect(clock(left(t, at(30, 10)))).toBe('20:00');
});
test('a forgotten timer stops at its length', () => {
  expect(over(timer(), at(30, 9, 50))).toBe(true);
  expect(toFocus(timer(), at(31, 9))).toMatchObject({ id: 't', day: '2026-12-30', minutes: 50 });
  expect(toFocus(timer(), at(30, 9) + 59_000)).toBeNull();
  expect(pause(timer(), at(30, 12)).pausedAt).toBeUndefined();
});
test('past midnight it belongs to the day it started', () => {
  expect(toFocus(timer({ start: at(30, 23, 40) }), at(31, 0, 20))).toMatchObject({ day: '2026-12-30', minutes: 40 });
});
test('targets and XP', () => {
  const all = [focus(28, 9, 40), focus(28, 14, 25), focus(29, 9, 50), focus(30, 9, 50)];
  const targets = [{ day: '2026-12-30', minutes: 45 }];
  expect(targetOn(targets, '2026-12-29')).toBe(60);
  expect(share(all, targets, '2026-12-30')).toBeGreaterThan(1);
  expect(xp(all, targets, '2026-12-30')).toBe(20);
});
test('labels, best hours and distractions', () => {
  const all = [24, 25, 26, 28, 29].map((d) => focus(d, 9, 90)).concat(focus(29, 20, 30, { label: 'Email', distractions: [{ at: 1, note: 'phone' }] }));
  expect(labels(all)).toEqual(['Email', 'Thesis']);
  expect(byLabel(all, '2026-12-28')).toEqual([{ label: 'Thesis', minutes: 180 }, { label: 'Email', minutes: 30 }]);
  const h = hours(all, '2026-12-30');
  expect(h.each[9]).toBe(300);
  expect(h.each[10]).toBe(150);
  expect(h.best).toBe(9);
  expect(hours(all.slice(0, 4), '2026-12-30').best).toBeNull();
  expect(distractedPerHour(all)).toBe(0.1);
  expect(distractedPerHour([focus(30, 9, 30)])).toBeNull();
});
