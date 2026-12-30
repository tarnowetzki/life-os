import { addDays, toDay, type Day } from '../../core/dates';

export interface Distraction {
  at: number;
  note: string;
}
/** A focus that is running or paused. There is one at a time, shared by all devices. */
export interface Timer {
  id: string;
  start: number;
  /** Chosen length in minutes. It stops by itself there, so a forgotten timer never runs all night. */
  planned: number;
  label: string;
  /** Milliseconds of breaks that are over. */
  paused: number;
  pausedAt?: number;
  distractions: Distraction[];
}
export interface Focus {
  id: string;
  /** The day it started, also when it ran past midnight. */
  day: Day;
  start: number;
  /** Minutes really focused, without breaks. */
  minutes: number;
  planned: number;
  label: string;
  distractions: Distraction[];
}
/** Minutes a day from a day on. Earlier days keep theirs. */
export interface Target {
  day: Day;
  minutes: number;
}

export const LENGTHS = [25, 50, 90];
export const FIRST_TARGET = 60;
export const XP = 10;
/** Anything shorter was a slip of the finger and isn't kept. */
export const SHORTEST = 1;
const MIN = 60_000;

export const focused = (t: Timer, now: number) => Math.min(t.planned * MIN, Math.max(0, (t.pausedAt ?? now) - t.start - t.paused));
export const left = (t: Timer, now: number) => t.planned * MIN - focused(t, now);
export const over = (t: Timer, now: number) => left(t, now) <= 0;
export const pause = (t: Timer, now: number): Timer => (t.pausedAt || over(t, now) ? t : { ...t, pausedAt: now });
export function resume(t: Timer, now: number): Timer {
  if (!t.pausedAt) return t;
  const { pausedAt, ...rest } = t;
  return { ...rest, paused: t.paused + Math.max(0, now - pausedAt) };
}
export const clock = (ms: number) => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
/** What is kept when it ends. The id comes from the timer, so ending it on two devices counts once. */
export function toFocus(t: Timer, now: number): Focus | null {
  const minutes = Math.floor(focused(t, now) / MIN);
  if (minutes < SHORTEST) return null;
  return { id: t.id, day: toDay(new Date(t.start)), start: t.start, minutes, planned: t.planned, label: t.label, distractions: t.distractions };
}

export const targetOn = (all: Target[], day: Day) => all.filter((t) => t.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.minutes ?? FIRST_TARGET;
export function perDay(all: Focus[]): Map<Day, number> {
  const out = new Map<Day, number>();
  for (const f of all) out.set(f.day, (out.get(f.day) ?? 0) + f.minutes);
  return out;
}
export const share = (all: Focus[], targets: Target[], day: Day) => (perDay(all).get(day) ?? 0) / targetOn(targets, day);
/** Only for days that reached the target, so many short sessions don't pay more than one long one. */
export const xp = (all: Focus[], targets: Target[], now: Day) => [...perDay(all)].filter(([d, m]) => d <= now && m >= targetOn(targets, d)).length * XP;

/** Labels used before, the most recent first. */
export const labels = (all: Focus[]) => [...new Set([...all].sort((a, b) => b.start - a.start).map((f) => f.label).filter(Boolean))];
export function byLabel(all: Focus[], from: Day): { label: string; minutes: number }[] {
  const sums = new Map<string, number>();
  for (const f of all) if (f.day >= from) sums.set(f.label, (sums.get(f.label) ?? 0) + f.minutes);
  return [...sums].map(([label, minutes]) => ({ label, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/** Days with a focus before the best hours mean anything. */
export const ENOUGH_DAYS = 5;
/** Focused minutes in each hour of the day over four weeks, and the best two hours in a row. Breaks are not placed exactly. */
export function hours(all: Focus[], now: Day) {
  const recent = all.filter((f) => f.day > addDays(now, -28) && f.day <= now);
  const each = Array<number>(24).fill(0);
  for (const f of recent) {
    const d = new Date(f.start);
    let at = d.getHours() * 60 + d.getMinutes(), rest = f.minutes;
    while (rest > 0) {
      const part = Math.min(rest, 60 - (at % 60));
      each[Math.floor(at / 60) % 24] += part;
      at += part;
      rest -= part;
    }
  }
  const pairs = each.slice(0, 23).map((n, i) => n + each[i + 1]);
  const best = new Set(recent.map((f) => f.day)).size >= ENOUGH_DAYS ? pairs.indexOf(Math.max(...pairs)) : null;
  return { each, best };
}

/** How often you were distracted in an hour of focus, once there is an hour to go by. */
export function distractedPerHour(all: Focus[]): number | null {
  const minutes = all.reduce((n, f) => n + f.minutes, 0);
  return minutes < 60 ? null : Math.round((all.reduce((n, f) => n + f.distractions.length, 0) / minutes) * 600) / 10;
}
