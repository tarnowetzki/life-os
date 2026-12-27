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

/** What a module plugs into the app. A module only ever reads and writes its own records. */
export interface Built {
  Screen: ComponentType;
  today: (day: Day) => TodayItem[];
  xp: (day: Day) => number;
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
