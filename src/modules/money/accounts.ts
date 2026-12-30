import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { allAccounts, type Account, type Book, type Kind, type Move } from './balances';
import { entries } from './data';
import { euro } from './logic';

/** Kept apart from the entries of Money, so that older versions of the app aren't surprised by them. */
const MODULE = 'accounts';
export const SCHEMA = 1;
const keep = (kind: string, { id, ...data }: { id: string }) => store.save([{ module: MODULE, kind, id, data, schema: SCHEMA }]);
const gone = (kind: string, id: string) => store.save([{ module: MODULE, kind, id, data: null, schema: SCHEMA }]);

export const accounts = () => allAccounts(store.list<Account>(MODULE, 'account', SCHEMA));
export const moves = () => store.list<Move>(MODULE, 'move', SCHEMA);
export const book = (): Book => ({ accounts: accounts(), moves: moves(), entries: entries() });

export const addAccount = (kind: Exclude<Kind, 'checking'>, name: string) => keep('account', { id: newId(), kind, name: name.trim(), at: Date.now() } as Account);
export const rename = (a: Account, name: string) => keep('account', { ...a, name: name.trim() } as Account);
/** Also how a wrong balance is put right: what came before no longer counts. */
export const setStart = (a: Account, cents: number, day: Day = today(), at = Date.now()) => keep('account', { ...a, start: { day, at, cents } } as Account);
export const removeAccount = (id: string) => gone('account', id);
export const move = (from: string, to: string, cents: number, day: Day = today()) => keep('move', { id: newId(), day, at: Date.now(), from, to, cents } as Move);
export const undoMove = (m: Move) => keep('move', { ...m, undone: true } as Move);
export const putBack = (m: Move) => keep('move', { ...m, undone: undefined } as Move);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'account') {
    const a = data as Account;
    return { what: `Account ${a.name}`, facts: [a.name, a.start ? `${euro(a.start.cents)} on ${shortDay(a.start.day)}` : 'no starting amount'] };
  }
  const m = data as Move, name = (id: string) => accounts().find((a) => a.id === id)?.name ?? 'an account that is gone';
  return { what: `Moved money, ${shortDay(m.day)}`, facts: [`${name(m.from)} to ${name(m.to)}`, euro(m.cents), ...(m.undone ? ['taken back'] : [])] };
};
