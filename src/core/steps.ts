import { backend, type StepsView } from './backend';
import { daySteps, writeSteps, type Steps } from './body';
import { addDays, toDay, type Day } from './dates';
import { settings } from './settings';
import { store } from './store';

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

/** Saves the days in the phone's file, and only then has the file deleted. */
export async function importSteps(): Promise<Imported> {
  if (!settings.kept('stats')) return 'none';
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
  await backend.stepsSaved(file.written);
  return 'saved';
}

export const steps: { view: StepsView } = { view: { icloud: false, on: false, last: 0 } };
export async function refreshSteps() {
  steps.view = await backend.stepsView();
  store.touch();
}

/** Looks for a new file when the app opens, when it comes to the front, and now and then. */
export async function startSteps() {
  await refreshSteps();
  let busy = false;
  const look = async () => {
    if (busy || !steps.view.on) return;
    busy = true;
    try {
      if ((await importSteps()) === 'saved') await refreshSteps();
    } catch {
      // iCloud may be offline or still starting. The file stays, so the next look finds it.
    } finally {
      busy = false;
    }
  };
  void look();
  setInterval(look, 5 * 60_000);
  window.addEventListener('focus', look);
}
