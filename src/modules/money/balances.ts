import type { Day } from '../../core/dates';
import type { Entry } from './logic';

export type Kind = 'checking' | 'savings' | 'invested';
/** Everything up to and including the moment it was set is already in it. */
export interface Start {
  day: Day;
  at: number;
  cents: number;
}
export interface Account {
  id: string;
  /** Can't change afterwards. */
  kind: Kind;
  name: string;
  at: number;
  start?: Start;
}
/** One record for both sides, so that a euro is only ever in one place. */
export interface Move {
  id: string;
  day: Day;
  at: number;
  from: string;
  to: string;
  cents: number;
  /** Taken back, but kept so that it can be put back. */
  undone?: boolean;
}
export interface Book {
  accounts: Account[];
  moves: Move[];
  entries: Entry[];
}

export const CHECKING = 'checking', INVESTED = 'invested';
/** There from the beginning, with a name that can be changed. */
export const FIRST: Account[] = [
  { id: CHECKING, kind: 'checking', name: 'Checking', at: 0 },
  { id: 'savings', kind: 'savings', name: 'Savings', at: 1 },
  { id: INVESTED, kind: 'invested', name: 'Investments', at: 2 },
];
export const allAccounts = (saved: Account[]) => [...FIRST.filter((f) => !saved.some((a) => a.id === f.id)), ...saved].sort((a, b) => a.at - b.at);

/** An amount under Invested in Money is a move from checking to investments. It is read as one, so nothing saved has to be changed. A correction below zero goes the other way. */
const asMove = (e: Entry): Move => (e.cents < 0
  ? { id: e.id, day: e.day, at: e.at, from: INVESTED, to: CHECKING, cents: -e.cents }
  : { id: e.id, day: e.day, at: e.at, from: CHECKING, to: INVESTED, cents: e.cents });
export const allMoves = (b: Book) => [...b.moves.filter((m) => !m.undone), ...b.entries.filter((e) => e.side === 'invested' && !e.skipped && e.cents).map(asMove)];

const after = (s: Start | undefined, x: { day: Day; at: number }) => !s || x.day > s.day || (x.day === s.day && x.at > s.at);
/** What is in every account at the end of a day. */
export function balances(b: Book, now: Day): Map<string, number> {
  const out = new Map(b.accounts.map((a) => [a.id, a.start && a.start.day <= now ? a.start.cents : 0]));
  const start = new Map(b.accounts.map((a) => [a.id, a.start]));
  const add = (id: string, x: { day: Day; at: number }, cents: number) => {
    if (out.has(id) && x.day <= now && after(start.get(id), x)) out.set(id, out.get(id)! + cents);
  };
  for (const e of b.entries) if (!e.skipped && e.side !== 'invested') add(CHECKING, e, e.side === 'in' ? e.cents : -e.cents);
  for (const m of allMoves(b)) {
    add(m.from, m, -m.cents);
    add(m.to, m, m.cents);
  }
  return out;
}
/** What the tower shows: everything outside checking. */
export function aside(b: Book, now: Day): number {
  const each = balances(b, now);
  return b.accounts.filter((a) => a.kind !== 'checking').reduce((n, a) => n + (each.get(a.id) ?? 0), 0);
}
/** Left over this month and not moved yet. Never more than checking holds, and money brought back from savings doesn't count as left over again. */
export function waiting(b: Book, now: Day): number {
  const month = (x: { day: Day }) => x.day.slice(0, 7) === now.slice(0, 7) && x.day <= now;
  const left = b.entries.filter((e) => month(e) && !e.skipped && e.side !== 'invested').reduce((n, e) => n + (e.side === 'in' ? e.cents : -e.cents), 0);
  const out = allMoves(b).filter(month).reduce((n, m) => n + (m.from === CHECKING ? m.cents : 0) - (m.to === CHECKING ? m.cents : 0), 0);
  return Math.max(0, Math.min(left, left - out, balances(b, now).get(CHECKING) ?? 0));
}

/** Why a move can't happen, or nothing. */
export function refused(b: Book, m: Pick<Move, 'from' | 'to' | 'cents'>, now: Day): 'amount' | 'same' | 'short' | null {
  if (!(m.cents > 0) || !Number.isInteger(m.cents)) return 'amount';
  if (m.from === m.to) return 'same';
  return m.cents > (balances(b, now).get(m.from) ?? 0) ? 'short' : null;
}
/** Taking a move back is refused when a later one already used that money. */
export const canUndo = (b: Book, id: string, now: Day) => {
  const m = b.moves.find((x) => x.id === id);
  if (!m || m.undone) return false;
  const before = balances(b, now).get(m.to) ?? 0;
  const then = balances({ ...b, moves: b.moves.filter((x) => x.id !== id) }, now).get(m.to) ?? 0;
  return then >= 0 || then >= before;
};
/** Only one that was added, and that no move mentions, not even one that was taken back. */
export const canRemove = (b: Book, id: string) => !FIRST.some((a) => a.id === id) && !b.moves.some((m) => m.from === id || m.to === id);
export const nameFree = (all: Account[], name: string, id?: string) => !!name.trim() && !all.some((a) => a.id !== id && a.name.trim().toLowerCase() === name.trim().toLowerCase());
