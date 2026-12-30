import { weekday, type Day } from '../core/dates';

/** Something with a time of its own, on one day or on the same weekdays every week. */
export interface Block {
  id: string;
  name: string;
  /** "HH:MM" */
  from: string;
  minutes: number;
  /** 1 is Monday. */
  days?: number[];
  day?: Day;
  /** Days on which a weekly one doesn't happen. */
  not?: Day[];
  /** Whether its button starts the focus timer. */
  focus?: boolean;
}

const atMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const startOf = (b: Block) => atMinute(b.from);
export const endOf = (b: Block) => startOf(b) + b.minutes;
export const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const on = (all: Block[], day: Day) =>
  all.filter((b) => (b.day ? b.day === day : !!b.days?.includes(weekday(day)) && !b.not?.includes(day))).sort((a, b) => startOf(a) - startOf(b) || endOf(a) - endOf(b) || a.name.localeCompare(b.name));

/** Where a day stands at a minute since midnight. Of two at once, the one that started last is the current one. */
export function at(list: Block[], minute: number) {
  const current = list.filter((b) => startOf(b) <= minute && minute < endOf(b)).at(-1);
  const next = list.find((b) => startOf(b) > minute);
  return {
    current,
    /** Whole minutes left, counting the one that has begun. */
    left: current ? Math.ceil(endOf(current) - minute) : 0,
    part: current ? (minute - startOf(current)) / current.minutes : 0,
    next,
    until: next ? Math.ceil(startOf(next) - minute) : 0,
  };
}
/** Pairs that overlap, to point out while planning. */
export const clashes = (list: Block[], b: Block) => list.filter((x) => x.id !== b.id && startOf(x) < endOf(b) && startOf(b) < endOf(x));
/** A focus started from a block fills what is left of it, but at least 5 minutes. */
export const focusLength = (b: Block, minute: number) => Math.max(5, Math.min(b.minutes, Math.floor(endOf(b) - minute)));
