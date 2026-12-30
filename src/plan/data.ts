import type { Write } from '../core/backend';
import { shortDay, WEEKDAYS, type Day } from '../core/dates';
import type { Describe } from '../core/modules';
import { newId, store } from '../core/store';
import type { Block } from './logic';

const MODULE = 'plan';
export const SCHEMA = 1;
const record = ({ id, ...data }: Block): Write => ({ module: MODULE, kind: 'block', id, data, schema: SCHEMA });

export const blocks = () => store.list<Block>(MODULE, 'block', SCHEMA);
export const saveBlock = (b: Omit<Block, 'id'> & { id?: string }) => store.save([record({ ...b, id: b.id ?? newId() })]);
export const removeBlock = (id: string) => store.save([{ module: MODULE, kind: 'block', id, data: null, schema: SCHEMA }]);
/** Leaves out one day of a weekly one, or removes one that has a single day. */
export const skip = (b: Block, day: Day) => (b.day ? removeBlock(b.id) : store.save([record({ ...b, not: [...(b.not ?? []), day] })]));
/** Changes a weekly one for a single day. */
export function changeOnce(b: Block, day: Day, now: Omit<Block, 'id' | 'days' | 'day' | 'not'>) {
  const { days: _, not: __, ...one } = { ...b, ...now, id: newId(), day };
  return store.save([record({ ...b, not: [...(b.not ?? []), day] }), record(one)]);
}

export const describe: Describe = (_, __, data) => {
  const b = data as Block;
  return { what: `In your day: ${b.name}`, facts: [b.name, `${b.from}, ${b.minutes} min`, b.day ? shortDay(b.day) : (b.days ?? []).map((d) => WEEKDAYS[d - 1]).join(', '), ...(b.not?.length ? [`not on ${b.not.map(shortDay).join(', ')}`] : [])] };
};
