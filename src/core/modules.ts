import type { ComponentType } from 'react';
import type { Day } from './dates';

export type Group = 'body' | 'self' | 'mind' | 'work';
export const GROUP_COLOUR: Record<Group, string> = {
  body: '#7fe3d1',
  self: '#b3adff',
  mind: '#74c8ff',
  work: '#ffbf96',
};

/** One thing to do today, shown on the Today page and as one part of the ring. */
export interface TodayItem {
  key: string;
  name: string;
  note: string;
  xp: number;
  done: boolean;
  /** Ticks it off. Without this, clicking it opens the module, where it gets done. */
  toggle?: () => void;
}

/** A saved entry in words, to compare two versions of it. */
export interface Described {
  what: string;
  /** Short facts. Only the ones that differ between two versions are shown. */
  facts: string[];
}
export type Describe = (kind: string, id: string, data: unknown) => Described;

/** What a module plugs into the app. A module only ever reads and writes its own records. */
export interface Built {
  /** The newest record format it can read. */
  schema: number;
  describe: Describe;
  Screen: ComponentType;
  today: (day: Day) => TodayItem[];
  xp: (day: Day) => number;
  /** How full its circle is today, from 0 to 100. Without this, the circle shows the way to the next level. */
  ring?: (day: Day) => number | null;
}

export interface LifeModule {
  id: string;
  name: string;
  group: Group;
  /** Place on the skill map, which is 1000 by 820. */
  x: number;
  y: number;
  parent?: string;
  about: string;
  built?: Built;
}
