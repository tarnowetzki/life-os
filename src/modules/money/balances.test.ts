import { expect, test } from 'vitest';
import { allAccounts, aside, balances, canRemove, canUndo, nameFree, refused, waiting, type Book, type Move } from './balances';
import type { Entry } from './logic';

const now = '2026-12-30';
let at = 0;
const e = (side: Entry['side'], euros: number, day = '2026-12-10') => ({ id: `e${++at}`, at, side, day, category: 'x', note: '', cents: euros * 100 }) as Entry;
const m = (from: string, to: string, euros: number, day = '2026-12-20'): Move => ({ id: `m${++at}`, at, day, from, to, cents: euros * 100 });
const book = (entries: Entry[], moves: Move[] = [], saved = {}): Book => ({ entries, moves, accounts: allAccounts(Object.entries(saved).map(([id, start]) => ({ ...allAccounts([]).find((a) => a.id === id)!, start: start as never }))) });
const all = (b: Book) => [...balances(b, now).values()].map((c) => c / 100);
const month = () => [e('in', 2050), e('out', 1355), e('invested', 300)];

test('left over money stays in checking until it is moved, and a euro is in one place', () => {
  const b = book(month());
  expect(all(b)).toEqual([395, 0, 300]);
  expect(waiting(b, now)).toBe(39_500);
  b.moves.push(m('checking', 'savings', 200));
  expect(all(b)).toEqual([195, 200, 300]);
  expect(aside(b, now)).toBe(50_000);
  b.moves.push(m('savings', 'invested', 50));
  expect(all(b)).toEqual([195, 150, 350]);
  expect(aside(b, now)).toBe(50_000);
});
test('money brought back beyond what was moved this month is not left over again', () => {
  const b = book([e('in', 100)], [m('savings', 'checking', 500)], { savings: { day: '2026-01-01', at: 0, cents: 100_000 } });
  expect(waiting(b, now)).toBe(10_000);
  expect(all(b)[0]).toBe(600);
});
test('a starting amount already holds what came before it', () => {
  const entries = [e('invested', 300, '2026-11-01'), e('invested', 100, '2026-12-15')], cut = at;
  entries.push(e('invested', 70, '2026-12-15'));
  expect(balances(book(entries, [], { invested: { day: '2026-12-15', at: cut, cents: 500_000 } }), now).get('invested')).toBe(507_000);
});
test('moves that make no sense are refused', () => {
  const b = book(month());
  expect(refused(b, m('checking', 'savings', 395), now)).toBeNull();
  expect(refused(b, m('checking', 'savings', 396), now)).toBe('short');
  expect(refused(b, m('savings', 'savings', 1), now)).toBe('same');
  expect(refused(b, m('checking', 'savings', 0), now)).toBe('amount');
});
test('undo is refused once a later move used the money', () => {
  const first = m('checking', 'savings', 200), later = m('savings', 'invested', 150), b = book(month(), [first, later]);
  expect(canUndo(b, first.id, now)).toBe(false);
  expect(canUndo(b, later.id, now)).toBe(true);
  b.moves = [first, { ...later, undone: true }];
  expect(canUndo(b, first.id, now)).toBe(true);
  expect(all(b)).toEqual([195, 200, 300]);
});
test('accounts keep different names, and only unused added ones go', () => {
  const b = book([], [m('checking', 'pot', 5)]);
  b.accounts.push({ id: 'pot', kind: 'savings', name: 'Holiday', at: 9 }, { id: 'new', kind: 'savings', name: 'House', at: 10 });
  expect([canRemove(b, 'checking'), canRemove(b, 'pot'), canRemove(b, 'new')]).toEqual([false, false, true]);
  expect([nameFree(b.accounts, ' holiday'), nameFree(b.accounts, 'Holiday', 'pot'), nameFree(b.accounts, ' ')]).toEqual([false, true, false]);
});
