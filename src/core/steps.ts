import { backend, type StepsView, type Write } from './backend';
import { addDays, shortDay, toDay, today, type Day } from './dates';
import type { Describe } from './modules';
import { settings } from './settings';
import { store } from './store';

const MODULE = 'steps';
export const SCHEMA = 1;

/** Steps and energy from moving, one record a day. They come from the iPhone. */
export interface Steps {
  steps: number;
  kcal: number;
}
export type StepDay = Steps & { day: Day };
export const allSteps = () => store.list<StepDay>(MODULE, 'steps', SCHEMA);
export const daySteps = (day: Day) => allSteps().find((s) => s.day === day);
export const writeSteps = (day: Day, s: Steps): Write => ({ module: MODULE, kind: 'steps', id: day, data: { day, ...s }, schema: SCHEMA });

/** The step goal from a day on. Earlier days keep the goal they had. */
export interface Goal {
  day: Day;
  steps: number;
}
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export const saveGoal = (steps: number, day: Day = today()) =>
  store.save([{ module: MODULE, kind: 'goal', id: day, data: { day, steps }, schema: SCHEMA }]);

export const describeSteps: Describe = (kind, _, data) => {
  if (kind === 'goal') {
    const g = data as Goal;
    return { what: `Step goal from ${shortDay(g.day)}`, facts: [`${g.steps.toLocaleString('en-GB')} steps a day`] };
  }
  const s = data as StepDay;
  return { what: `Steps, ${shortDay(s.day)}`, facts: [`${s.steps.toLocaleString('en-GB')} steps`, `${s.kcal} kcal`] };
};

/** Version 0.5.0 saved steps under Body stats. This copies them over once. */
async function bringOver() {
  const old = store.list<StepDay>('stats', 'steps', 1).filter((s) => !daySteps(s.day));
  if (old.length) await store.save(old.map((s) => writeSteps(s.day, { steps: s.steps, kcal: s.kcal })));
}

/** Shortcuts writes numbers the way the phone does, so "8412", "8.412" and "310,5" can all turn up. */
function toNumber(text: string, whole: boolean): number {
  if (whole && /^\d{1,3}([.,\s]\d{3})+$/.test(text)) return Number(text.replace(/\D/g, ''));
  return Number(text.replace(/\s/g, '').replace(',', '.'));
}

/** Reads lines like "steps 2026-12-27 8412" and "kcal 2026-12-27 310.5". `clean` is false if any line made no sense. */
export function parseSteps(text: string, written: Day): { days: Map<Day, Partial<Steps>>; clean: boolean } {
  const days = new Map<Day, Partial<Steps>>();
  let clean = true;
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = /^(steps|kcal)\s+(\d{4}-\d\d-\d\d)\s+(\d[\d.,\s]*?)(?:\s*[a-z]+)?$/i.exec(line);
    const what = m?.[1].toLowerCase() as 'steps' | 'kcal' | undefined;
    const value = m ? Math.round(toNumber(m[3], what === 'steps')) : NaN;
    if (!m || !what || !Number.isFinite(value)) {
      clean = false;
      continue;
    }
    const day = m[2];
    // The phone looks back a number of hours, so the first day in the file is only part of a day.
    if (day < addDays(written, -7) || day > written) continue;
    const d = days.get(day) ?? {};
    days.set(day, { ...d, [what]: Math.max(d[what] ?? 0, value) });
  }
  return { days, clean };
}

export type Imported = 'none' | 'saved' | 'unclear';

/** Saves the days in the phone's file, and only then notes that it was read. */
export async function importSteps(): Promise<Imported> {
  if (!settings.moduleOn(MODULE)) return 'none';
  const file = await backend.stepsRead();
  if (!file) return 'none';
  const { days, clean } = parseSteps(file.text, toDay(new Date(file.written)));
  const changed = [...days].flatMap(([day, now]) => {
    const old = daySteps(day);
    // A day only ever grows, so an older file can't take steps away.
    const next = { steps: Math.max(old?.steps ?? 0, now.steps ?? 0), kcal: Math.max(old?.kcal ?? 0, now.kcal ?? 0) };
    return old && next.steps === old.steps && next.kcal === old.kcal ? [] : [writeSteps(day, next)];
  });
  if (changed.length) {
    await backend.save(changed);
    await store.reload();
  }
  if (!days.size || !clean) return 'unclear';
  await backend.stepsSaved(file.md5, file.written);
  return 'saved';
}

export const steps: { view: StepsView } = { view: { on: false, started: false, last: 0 } };
export async function refreshSteps() {
  steps.view = await backend.stepsView();
  store.touch();
}

/** Looks for a new file when the app opens, when it comes to the front, and now and then. */
export async function startSteps() {
  await refreshSteps();
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      if (settings.moduleOn(MODULE)) await bringOver();
      if (!steps.view.started) return;
      await importSteps();
      await refreshSteps();
    } catch {
      // Probably no internet. The file stays, so the next look finds it.
    } finally {
      busy = false;
    }
  };
  void look();
  setInterval(look, 60_000);
  window.addEventListener('focus', look);
}
