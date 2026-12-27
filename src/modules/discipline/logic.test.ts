import { describe as group, expect, it } from 'vitest';
import { addDays, daysBetween, weekday, weekStart } from '../../core/dates';
import { dayState, doneDays, listFor, percent, quitStats, score, streak, total, xp, type Habit, type Schedule } from './logic';

// 2026-12-21 is a Monday.
const NOW = '2026-12-27';
const habit = (schedule: Schedule, start = '2026-12-07', id = 'h'): Habit => ({
  id, name: id, start, order: 0, schedules: [{ from: start, schedule }],
});
const days = (...d: string[]) => new Set(d);
const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

group('dates', () => {
  it('handles weeks, year ends and clock changes', () => {
    expect(weekday('2026-12-27')).toBe(7);
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
  });
});

group('streaks', () => {
  const daily = habit({ type: 'daily' });
  it('waits for today instead of breaking', () => {
    expect(streak(daily, days(...run('2026-12-20', 7)), NOW).length).toBe(7);
  });
  it('forgives one missed day but not two in a row', () => {
    expect(streak(daily, days(...run('2026-12-20', 3), ...run('2026-12-24', 4)), NOW).length).toBe(7);
    expect(streak(daily, days(...run('2026-12-20', 3), ...run('2026-12-25', 3)), NOW).length).toBe(3);
  });
  it('forgives one miss a week at most', () => {
    const except = (...gone: string[]) => new Set(run('2026-12-07', 21).filter((d) => !gone.includes(d)));
    expect(streak(daily, except('2026-12-20', '2026-12-24'), NOW).length).toBe(6);
    expect(streak(daily, except('2026-12-17', '2026-12-24'), NOW).length).toBe(19);
  });
  it('skips days that were not asked for', () => {
    const mwf = habit({ type: 'days', days: [1, 3, 5] });
    expect(streak(mwf, days('2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25'), NOW).length).toBe(4);
  });
  it('counts weeks for weekly habits', () => {
    const h = habit({ type: 'weekly', times: 2 });
    const d = days('2026-12-08', '2026-12-09', '2026-12-15', '2026-12-16', '2026-12-22');
    expect(streak(h, d, NOW)).toEqual({ length: 2, unit: 'week' });
    d.add('2026-12-23');
    expect(streak(h, d, NOW).length).toBe(3);
  });
});

group('scores', () => {
  it('does not count today until it is done', () => {
    const h = habit({ type: 'daily' }, '2026-12-26');
    expect(percent(score(h, days('2026-12-26'), '2026-12-01', NOW, NOW))).toBe(100);
    expect(percent(score(h, days(), '2026-12-01', NOW, NOW))).toBe(0);
    expect(percent(score(habit({ type: 'daily' }, NOW), days(), '2026-12-01', NOW, NOW))).toBeNull();
  });
  it('caps a week at its target and allows for a mid-week start', () => {
    const h = habit({ type: 'weekly', times: 3 }, '2026-12-19');
    // Only two days were left in the first week, so two is all it asks for.
    expect(score(h, days('2026-12-19', '2026-12-20', '2026-12-21'), '2026-12-01', NOW, NOW)).toEqual({ done: 3, wanted: 3 });
  });
  it('keeps the old rule for days before a schedule change', () => {
    const h = habit({ type: 'daily' }, '2026-12-21');
    h.schedules.push({ from: '2026-12-24', schedule: { type: 'days', days: [7] } });
    expect(score(h, days(...run('2026-12-21', 3)), '2026-12-01', NOW, NOW)).toEqual({ done: 3, wanted: 3 });
  });
});

group('days', () => {
  const a = habit({ type: 'daily' }, '2026-12-21', 'a');
  const b = habit({ type: 'weekly', times: 1 }, '2026-12-21', 'b');
  const done = doneDays([
    { habit: 'a', day: '2026-12-21', done: true },
    { habit: 'b', day: '2026-12-22', done: true },
    { habit: 'a', day: '2026-12-23', done: false },
  ]);
  it('colours each kind of day', () => {
    const at = (d: string) => dayState([a, b], done, d, NOW).state;
    expect(at('2026-12-20')).toBe('out');
    expect(at('2026-12-21')).toBe('all');
    expect(at('2026-12-22')).toBe('some');
    expect(at('2026-12-23')).toBe('none');
    expect(at(NOW)).toBe('open');
    expect(dayState([b], done, '2026-12-24', NOW).state).toBe('rest');
  });
  it('stops asking for a weekly habit once its target is met', () => {
    expect(listFor([a, b], done, NOW).map((h) => h.id)).toEqual(['a']);
    expect(listFor([a, b], done, '2026-12-22').map((h) => h.id)).toEqual(['a', 'b']);
  });
  it('stops asking for an archived habit but keeps its history', () => {
    const old = { ...a, end: '2026-12-25' };
    expect(listFor([old], done, NOW)).toEqual([]);
    expect(total([old], done, '2026-12-01', NOW, NOW)).toEqual({ done: 1, wanted: 4 });
  });
  it('gives XP for ticks and full days', () => {
    expect(xp([a, b], done, NOW)).toBe(10 + 20 + 10);
  });
});

group('quitting', () => {
  it('counts days since the last slip and the longest run', () => {
    const q = { id: 'q', name: 'Snooze', start: '2026-12-01', order: 0 };
    const slip = (day: string) => ({ id: day, quit: 'q', day });
    expect(quitStats(q, [], NOW)).toEqual({ days: 26, longest: 26, slips: 0 });
    expect(quitStats(q, [slip('2026-12-25'), slip('2026-12-11'), slip('2026-12-25')], NOW)).toEqual({ days: 2, longest: 14, slips: 2 });
  });
});
