import type { Write } from '../../core/backend';
import { today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { addMonths, allCategories, confirmId, euro, goalText, lastDay, longMonth, monthOf, SIDES, type Category, type Entry, type Goal, type Month, type Repeat, type Side } from './logic';
import { shortDay } from '../../core/dates';

const MODULE = 'money';
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const entries = () => store.list<Entry>(MODULE, 'entry', SCHEMA);
export const repeats = () => store.list<Repeat>(MODULE, 'repeat', SCHEMA);
export const categories = () => allCategories(store.list<Category>(MODULE, 'category', SCHEMA));
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export const finished = (): Month[] => store.list<{ done: true }>(MODULE, 'month', SCHEMA).map((m) => m.id);
export const entryOf = (id?: string) => entries().find((e) => e.id === id);
export const repeatOf = (id?: string) => repeats().find((r) => r.id === id);
export const categoryName = (id: string) => categories().find((c) => c.id === id)?.name ?? 'Unknown';

/** Today, or the last day of a month that is over. */
export const dayIn = (m: Month): Day => (m === monthOf(today()) ? today() : lastDay(m));

/** Saves an amount, and what happens to it in later months. */
export function saveEntry(e: Omit<Entry, 'id' | 'at'> & { id?: string; at?: number }, every: boolean, onward: boolean) {
  const entry = { ...e, id: e.id ?? newId(), at: e.at ?? Date.now() } as Entry;
  const m = monthOf(entry.day), old = repeatOf(entry.repeat), on = !!old && (!old.until || old.until > m);
  const writes: Write[] = [];
  if (every && !on) {
    const r: Repeat = { id: newId(), side: entry.side, category: entry.category, cents: entry.cents, note: entry.note, from: m };
    entry.repeat = r.id;
    writes.push(record('repeat', r));
  } else if (!every && on) writes.push(record('repeat', { ...old, until: m } as Repeat));
  else if (old && on && onward) writes.push(record('repeat', { ...old, cents: entry.cents, note: entry.note } as Repeat));
  return store.save([record('entry', entry), ...writes]);
}
export const removeEntry = (id: string) => store.save([gone('entry', id)]);

const fromRepeat = (r: Repeat, m: Month): Entry => ({ id: confirmId(r, m), day: dayIn(m), at: Date.now(), side: r.side, category: r.category, cents: r.cents, note: r.note, repeat: r.id });
export const confirm = (list: Repeat[], m: Month) => store.save(list.map((r) => record('entry', fromRepeat(r, m))));
export const draft = (r: Repeat, m: Month) => fromRepeat(r, m);
export const skip = (r: Repeat, m: Month) => store.save([record('entry', { ...fromRepeat(r, m), day: `${m}-01`, cents: 0, skipped: true } as Entry)]);
export const stop = (r: Repeat, m: Month) => store.save([record('repeat', { ...r, until: addMonths(m, -1) } as Repeat)]);

/** Adds a category, or brings back one with the same name. */
export function addCategory(side: Side, name: string): string {
  const same = categories().find((c) => c.side === side && c.name.toLowerCase() === name.toLowerCase());
  if (same && !same.gone) return same.id;
  const id: string = same?.id ?? newId();
  void store.save([record('category', { id, side, name, at: same?.at ?? Date.now() } as Category)]);
  return id;
}
export const renameCategory = (c: Category, name: string) => store.save([record('category', { ...c, name } as Category)]);
/** Its amounts stay in the months where they are. Its repeating ones stop. */
export function removeCategory(c: Category) {
  const m = monthOf(today());
  return store.save([record('category', { ...c, gone: true } as Category), ...repeats().filter((r) => r.category === c.id && (!r.until || r.until >= m)).map((r) => record('repeat', { ...r, until: addMonths(m, -1) } as Repeat))]);
}

export const saveGoal = (kind: Goal['kind'], cents: number, month: Month = monthOf(today())) => store.save([record('goal', { id: month, month, kind, cents } as Goal & { id: string })]);
export const finish = (m: Month, on: boolean) => store.save([on ? record('month', { id: m, done: true } as { id: string }) : gone('month', m)]);

export const describe: Describe = (kind, id, data) => {
  if (kind === 'month') return { what: longMonth(id), facts: ['finished'] };
  if (kind === 'goal') return { what: `Money goal from ${longMonth(id)}`, facts: [goalText(data as Goal, euro)] };
  if (kind === 'category') {
    const c = data as Category;
    return { what: `Money category ${c.name}`, facts: [SIDES[c.side].name, c.name, ...(c.gone ? ['removed'] : [])] };
  }
  const v = data as Entry & Repeat;
  const facts = [euro(v.cents), categoryName(v.category), ...(v.note ? [`note: ${v.note}`] : [])];
  if (kind === 'repeat') return { what: `${categoryName(v.category)}, every month`, facts: [...facts, ...(v.until ? [`until ${longMonth(v.until)}`] : [])] };
  return { what: `${categoryName(v.category)}, ${shortDay(v.day)}`, facts: [shortDay(v.day), ...(v.skipped ? ['not this month'] : facts)] };
};
