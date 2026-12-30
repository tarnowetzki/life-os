import type { Write } from '../../core/backend';
import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { pause, resume, toFocus, type Focus, type Target, type Timer } from './logic';

const MODULE = 'deepwork';
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const focuses = () => store.list<Focus>(MODULE, 'focus', SCHEMA);
export const targets = () => store.list<Target>(MODULE, 'target', SCHEMA);
/** The newest one, in case two devices each started one while they couldn't sync. */
export const timer = (): Timer | undefined => [...store.list<Timer>(MODULE, 'timer', SCHEMA)].sort((a, b) => b.start - a.start)[0];

const keep = (t: Timer) => store.save([record('timer', t)]);
/** Ends any timer that is still there, and starts a new one. */
export function start(planned: number, label: string, now = Date.now()) {
  const t: Timer = { id: newId(), start: now, planned, label: label.trim(), paused: 0, distractions: [] };
  return store.save([...ending(now), record('timer', t)]);
}
export const pauseTimer = (t: Timer) => keep(pause(t, Date.now()));
export const resumeTimer = (t: Timer) => keep(resume(t, Date.now()));
export const extend = (t: Timer, minutes: number) => keep({ ...t, planned: t.planned + minutes });
export const distracted = (t: Timer, note: string) => keep({ ...t, distractions: [...t.distractions, { at: Date.now(), note: note.trim() }] });
const ending = (now: number): Write[] =>
  store.list<Timer>(MODULE, 'timer', SCHEMA).flatMap((t) => {
    const f = toFocus(t, now);
    return [gone('timer', t.id), ...(f ? [record('focus', f)] : [])];
  });
export const stop = (now = Date.now()) => store.save(ending(now));
export const discard = (t: Timer) => store.save([gone('timer', t.id)]);

export const saveFocus = (f: Focus) => store.save([record('focus', f)]);
export const removeFocus = (id: string) => store.save([gone('focus', id)]);
export const saveTarget = (minutes: number, day: Day = today()) => store.save([record('target', { id: day, day, minutes } as Target & { id: string })]);

export const describe: Describe = (kind, _, data) => {
  if (kind === 'target') return { what: `Focus target from ${shortDay((data as Target).day)}`, facts: [`${(data as Target).minutes} min a day`] };
  if (kind === 'timer') {
    const t = data as Timer;
    return { what: 'Running focus timer', facts: [t.label || 'no label', `${t.planned} min`, t.pausedAt ? 'paused' : 'running', `${t.distractions.length} distractions`] };
  }
  const f = data as Focus;
  return { what: `Focus, ${shortDay(f.day)}`, facts: [f.label || 'no label', `${f.minutes} min`, `${f.distractions.length} distractions`] };
};
