import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groups, nextDate, nextRound, noteFor, xp, xpOn, type Task } from './logic';

const NOW = '2026-12-27'; // a Sunday
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, name: id, list: 'personal', at: 0, ...more });

describe('repeating', () => {
  it('keeps the day of the month through short months', () => {
    const r = { every: 'month', from: '2026-12-31' } as const;
    expect(nextDate(r, '2027-01-31')).toBe('2027-02-28');
    expect(nextDate(r, '2027-02-28')).toBe('2027-03-31');
  });
  it('handles leap days, weeks and long gaps', () => {
    expect(nextDate({ every: 'year', from: '2028-02-29' }, '2028-02-29')).toBe('2029-02-28');
    expect(nextDate({ every: 'year', from: '2028-02-29' }, '2031-06-01')).toBe('2032-02-29');
    expect(nextDate({ every: 'week', from: '2026-01-05' }, NOW)).toBe('2026-12-28');
    expect(nextDate({ every: 'day', from: '2020-01-01' }, NOW)).toBe('2026-12-28');
    expect(nextDate({ every: 'month', from: '2016-01-31' }, NOW)).toBe('2026-12-31');
  });
  it('never piles up missed rounds, and skips ahead when finished early', () => {
    const rent = task('rent', { due: '2026-10-01', repeat: { every: 'month', from: '2026-10-01' }, steps: [{ id: 's', name: 's', done: true }] });
    expect(nextRound(rent, NOW)).toMatchObject({ id: 'rent@2027-01-01', due: '2027-01-01', steps: [{ done: false }] });
    expect(nextRound({ ...rent, due: '2027-01-01' }, NOW)!.due).toBe('2027-02-01');
  });
});

describe('the page', () => {
  it('moves overdue tasks to today and says so', () => {
    const late = task('late', { due: '2026-12-25' });
    const g = groups([task('soon', { due: '2026-12-28' }), late, task('high', { due: NOW, high: true }), task('any'), task('ok', { done: NOW }), task('old', { done: '2026-12-26' })], NOW);
    expect(g.today.map((t) => t.id)).toEqual(['high', 'late', 'ok']);
    expect(g.later.map((t) => t.id)).toEqual(['soon']);
    expect(g.undated.map((t) => t.id)).toEqual(['any']);
    expect(noteFor(late, 'Personal', NOW)).toBe('Personal, moved from Friday');
  });
});

describe('xp', () => {
  it('gives 5 per task, up to 25 a day', () => {
    const done = (n: number, day: string) => Array.from({ length: n }, (_, i) => task(`${day}${i}`, { done: day }));
    expect(xpOn(done(3, NOW), NOW)).toBe(15);
    expect(xp([...done(9, NOW), ...done(2, '2026-12-26'), ...done(1, '2026-12-28')], NOW)).toBe(35);
  });
});

describe('saving', () => {
  beforeEach(() => {
    vi.resetModules();
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 12), toFake: ['Date'] });
  });
  it('finishing a repeating task makes one next round, and undoing takes it back', async () => {
    const data = await import('./data');
    const { store } = await import('../core/store');
    await data.addTask({ name: ' Rent ', list: 'personal', repeat: { every: 'month', from: '' } });
    expect(data.tasks()[0]).toMatchObject({ name: 'Rent', due: NOW, repeat: { every: 'month', from: NOW } });
    await data.finish(data.tasks()[0]);
    expect(data.tasks().map((t) => t.due).sort()).toEqual([NOW, '2027-01-27']);
    await store.load(); // as saved on disk, not just in memory
    await data.reopen(data.tasks().find((t) => t.done)!);
    expect(data.tasks()).toHaveLength(1);

    await data.finish(data.tasks()[0]);
    const next = data.tasks().find((t) => !t.done)!;
    await data.editTask(next, { ...next, notes: 'mine' });
    await data.reopen(data.tasks().find((t) => t.done)!);
    expect(data.tasks()).toHaveLength(2);
    await data.finish(data.tasks().find((t) => t.due === NOW)!);
    expect(data.tasks().find((t) => t.id === next.id)!.notes).toBe('mine');
  });
  it('deleting a list keeps its tasks', async () => {
    const data = await import('./data');
    await data.addTask({ name: 'Milk', list: 'shopping' });
    await data.deleteList(data.lists()[2], 'personal');
    expect(data.lists().map((l) => l.id)).toEqual(['personal', 'work']);
    expect(data.tasks()[0].list).toBe('personal');
  });
});
