import { settings } from '../core/settings';
import * as goals from '../goals/data';
import { xp as goalXp } from '../goals/logic';
import * as plan from '../plan/data';
import * as accounts from './money/accounts';
import * as todo from '../todo/data';
import { xp as taskXp } from '../todo/logic';
import { MODULES } from '.';
import * as water from './water/data';
import { xp as waterXp } from './water/logic';

/** Parts of the app that keep entries without being a module on the map. */
export const OTHERS = { todo, goals, water, plan, accounts };
/** The newest format this version of the app can read, per module. */
export const KNOWN: Record<string, number> = { ...Object.fromEntries(MODULES.map((m) => [m.id, m.built?.schema ?? 0])), ...Object.fromEntries(Object.entries(OTHERS).map(([id, o]) => [id, o.SCHEMA])) };
export const describeOf = (module: string) => OTHERS[module as keyof typeof OTHERS]?.describe ?? MODULES.find((m) => m.id === module)?.built?.describe;
/** XP from everything, also from what is switched off, so that switching off never takes any away. */
export const allXp = (now: string) => MODULES.reduce((n, m) => n + (m.built?.xp(now) ?? 0), taskXp(todo.tasks(), now) + goalXp(goals.goals(), now) + waterXp(water.drinks(), water.goals(), now));
export const waterOn = () => settings.moduleOn('water');
