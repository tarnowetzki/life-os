import { expect, test } from 'vitest';
import { allOf, amounts, bars, calendar, count, doneBy, goalText, howFar, letterOf, logOf, long, perHour, placeAt, scale, share, walk, xp, type Book, type Session } from './logic';

const now = '2026-12-29';
let n = 0;
const book = (id: string, more: Partial<Book> = {}): Book => ({ id, title: id, author: '', kind: 'book', state: 'reading', at: 0, ...more });
const read = (b: string, day: string, page?: number, minutes?: number): Session => ({ id: `s${n++}`, book: b, day, at: n, kind: 'read', page, minutes, note: '' });
const hear = (b: string, day: string, minutes: number): Session => ({ id: `s${n++}`, book: b, day, at: n, kind: 'listen', minutes, note: '' });

test('pages follow from the time before, also when an older one is added later', () => {
  const b = book('a', { pages: 200, startPage: 50 });
  const all = [read('a', '2026-12-28', 120, 60)];
  expect(walk(b, all)[0].pages).toBe(70);
  all.push(read('a', '2026-12-27', 80));
  expect(walk(b, all).map((s) => [s.from, s.pages])).toEqual([[50, 30], [80, 40]]);
  expect(placeAt(b, all, '2026-12-27')).toEqual({ page: 80, minutes: 0, part: 0.4 });
  expect(placeAt(b, all, undefined, all[0].id).page).toBe(80);
  // Going back or past the end counts nothing extra.
  expect(walk(b, [...all, read('a', now, 100), read('a', now, 999)]).slice(2).map((s) => s.pages)).toEqual([0, 80]);
});
test('reading and listening to the same book', () => {
  const b = book('a', { kind: 'both', pages: 300, minutes: 600 });
  const steps = walk(b, [read('a', '2026-12-27', 30), hear('a', '2026-12-28', 60), read('a', now, 90)]);
  expect(steps.map((s) => [s.pages, s.after.page, s.after.minutes])).toEqual([[30, 30, 60], [0, 60, 120], [30, 90, 180]]);
  const audio = book('b', { kind: 'audio', minutes: 100 });
  expect(howFar(audio, placeAt(audio, [hear('b', now, 90), hear('b', now, 30)]))).toBe('1 h 40 of 1 h 40');
  expect([howFar(book('c'), { page: 12, minutes: 0 }), howFar(book('c'), { page: 0, minutes: 0 }), howFar(book('c', { kind: 'audio' }), { page: 0, minutes: 45 })]).toEqual(['Page 12', 'Not started yet', '45 min listened']);
});
test('when a book will be done', () => {
  const b = book('a', { pages: 100 });
  expect(doneBy(b, [read('a', now, 20)], now)).toBeNull();
  expect(doneBy(b, [read('a', '2026-12-26', 10), read('a', now, 40)], now)).toBe('2027-01-04');
  expect(doneBy(b, [read('a', '2026-11-01', 44), read('a', '2026-12-20', 50), read('a', now, 72)], now)).toBe('2027-01-12');
  expect(doneBy(book('a'), [read('a', '2026-12-26', 10), read('a', now, 40)], now)).toBeNull();
});
test('goals, guesses and XP', () => {
  const books = [book('a', { pages: 300 }), book('old', { state: 'finished', finished: now }), book('b', { kind: 'audio', state: 'finished', finished: '2026-12-28' })];
  const all = [read('a', '2026-12-25', 9), read('a', '2026-12-26', 19), hear('b', '2026-12-27', 15), read('a', '2026-12-28', undefined, 14), read('a', '2026-12-30', 90, 60)];
  const log = logOf(books, all);
  expect(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map((d) => share(log, [], d) >= 1)).toEqual([false, true, true, false]);
  // Two days, and one finished book that was logged here. The other was only put on the shelf.
  expect(xp(books, all, [], now)).toBe(45);
  expect(share(log, [{ day: '2026-12-26', minutes: 0, pages: 20 }], '2026-12-26')).toBe(0.5);
  const day = amounts(log, (d) => d === '2026-12-25');
  expect([day.guessed, day.read, allOf(day)]).toEqual([8, 0, 8]);
  expect(goalText({ minutes: 1, pages: 0 }) + goalText({ minutes: 15, pages: 10 })).toBe('1 minute15 minutes or 10 pages');
});
test('own pace', () => {
  const log = logOf([book('a')], [read('a', '2026-12-26', 10, 20), read('a', '2026-12-27', 20, 20), read('a', '2026-12-28', 30, 20), read('a', now, 40)]);
  expect([perHour(log), amounts(log, (d) => d === now).guessed]).toEqual([30, 20]);
});
test('charts and words', () => {
  const log = logOf([book('a')], [read('a', '2026-11-03', 10, 20), read('a', now, 12, 5)]);
  expect(bars(log, now, 'weeks').map((b) => b.label).filter(Boolean)).toEqual(['17 Dec', '21 Dec', '25 Dec', 'Today']);
  expect(bars(log, now, 'year').slice(-2).map((b) => b.read)).toEqual([20, 5]);
  expect([scale(0).lines, scale(75).max, scale(130).lines]).toEqual([[10], 90, [60, 120, 180]]);
  expect([calendar(now)[0], calendar(now).at(-1)]).toEqual(['2026-11-30', '2027-01-03']);
  expect(['The Hobbit', 'A Mind for Numbers', '1984', 'The', '«Дом»'].map(letterOf)).toEqual(['H', 'M', '1', 'T', 'Д']);
  expect([long(45), long(60), long(1143), long(390), count(1, 'page'), count(2140, 'page')]).toEqual(['45 min', '1 h', '19 h 03', '6 h 30', '1 page', '2,140 pages']);
});
