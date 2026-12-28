import { NOT_SYNCING, type Backend, type SyncStatus, type SyncView } from '../core/backend';
import { Drive, readKey } from './drive';
import { Log, phoneDisk, type Device } from './log';
import { hello, round, Trouble } from './round';

/** Keeps the phone's copy, and syncs it while the app is open. The screens use it like the laptop's. */

const APP = `phone ${__VERSION__}`;
const PAUSE = 2_000;
const EVERY = 60_000;
const RETRY = [5_000, 15_000, 60_000, 300_000];
const CLOCK_OFF = 5 * 60_000;

const log = new Log(phoneDisk());
const listeners = new Set<(changed: boolean) => void>();
const tell = (changed: boolean) => listeners.forEach((fn) => fn(changed));
let drive: Drive | null = null;
let show: { status: SyncStatus; problem: string; fails: number } = { status: 'synced', problem: '', fails: 0 };
let busy: Promise<void> | null = null;
let timer: number | undefined;

const later = (ms: number) => {
  clearTimeout(timer);
  timer = window.setTimeout(() => void once(), ms);
};

function once(asked = false): Promise<void> {
  busy ??= work(asked).finally(() => {
    busy = null;
    // Only the person can fix a sign-in.
    if (log.notes.key && show.status !== 'signin') later(show.fails ? RETRY[Math.min(show.fails, RETRY.length) - 1] : log.waiting() ? PAUSE : EVERY);
  });
  return busy;
}

async function work(asked: boolean) {
  if (!log.notes.key) return;
  if ((asked || log.waiting()) && (asked || show.status === 'synced')) {
    show.status = 'syncing';
    tell(false);
  }
  // It may take something in and then fail, so a failure counts as a change.
  let changed = true;
  try {
    drive ??= new Drive(log.notes.key);
    const report = await round(log, drive, APP);
    changed = report.changed;
    show = { status: 'synced', problem: '', fails: 0 };
    if (report.removed) {
      drive = null;
      await log.note(() => ({ key: null, gone: true }));
      changed = true;
    }
  } catch (e) {
    const t = e instanceof Trouble ? e : new Trouble('other', e instanceof Error ? e.message : String(e));
    const fails = show.fails + 1;
    // A hiccup at Google's end mostly fixes itself, so don't bother anyone at once.
    const status = t.why !== 'other' ? t.why : fails < 3 && !asked ? 'synced' : 'problem';
    show = { status, problem: status === 'problem' ? t.message : '', fails };
  }
  tell(changed);
}

const say = (e: unknown): Error => {
  if (!(e instanceof Trouble)) return e as Error;
  const text = { offline: 'There is no connection to Google. Check your internet and try again.', signin: 'Google did not accept this code. Sign in again on your laptop, then scan a new one.', full: 'This Google Drive is full.', other: e.message };
  return new Error(text[e.why]);
};

/** Takes the code from the laptop, and brings the entries here. */
export async function connect(text: string) {
  const key = readKey(text);
  if (!key) throw new Error('That is not the Life OS code. Open Settings on your laptop, choose Add a phone, and scan the second code.');
  const next = new Drive(key);
  try {
    const account = await next.address();
    const known = log.notes.account;
    if (known && known !== account && (log.records().length || log.waiting())) throw new Error('This phone has entries from another Google account. Disconnect it first, then scan again.');
    await busy;
    drive = next;
    if (log.notes.key) await log.note(() => ({ key }));
    else await log.join({ key, account, name: 'iPhone' });
  } catch (e) {
    throw say(e);
  }
  void navigator.storage?.persist?.();
  show = { status: 'synced', problem: '', fails: 0 };
  tell(true);
  void once(true);
}

/** Tells the laptop goodbye, and leaves nothing on this phone. */
export async function disconnect() {
  clearTimeout(timer);
  await busy;
  const d = drive ?? (log.notes.key && new Drive(log.notes.key));
  if (d) {
    const old = (await d.list().catch(() => [])).find((f) => f.name === `device-${log.notes.device}.json`);
    if (old) await hello(log, d, old, APP, Date.now(), true).catch(() => {});
  }
  drive = null;
  show = { status: 'synced', problem: '', fails: 0 };
  await log.wipe();
  localStorage.clear();
  tell(true);
}

export async function openPhone() {
  await log.open();
  document.addEventListener('visibilitychange', () => {
    // Also when it goes away, because iOS soon stops it from doing anything.
    if (document.visibilityState === 'visible' || log.waiting()) void once();
  });
  window.addEventListener('online', () => void once());
  void once();
}

const no = async (): Promise<never> => {
  throw new Error('This only works on your laptop.');
};

function view(): SyncView {
  const n = log.notes;
  const others: Device[] = Object.values(n.others).map((o) => o.device);
  const ahead = drive?.ahead ?? 0;
  return {
    ...NOT_SYNCING,
    on: !!n.key, status: show.status, problem: show.problem, waiting: log.waiting(), last: n.last, account: n.account, skip: n.skip, newer: n.newer, gone: n.gone,
    names: Object.fromEntries([...others.map((d) => [d.id, d.name]), [n.device, n.name]]),
    devices: [{ id: n.device, name: n.name, me: true, synced: n.last, skip: n.skip, phone: true }],
    clock: n.key && Math.abs(ahead) > CLOCK_OFF ? Math.round(ahead / 60_000) : null,
  };
}

export const phone: Backend = {
  load: async () => log.records(),
  save: async (writes) => {
    await log.save(writes);
    tell(false);
    if (show.status !== 'signin') later(PAUSE);
  },
  syncView: async () => view(),
  syncNow: () => once(true),
  onSync: async (fn) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  syncSignOut: disconnect,
  versionInfo: async () => ({ current: __VERSION__, previous: null }),
  listBackups: async () => [],
  checkUpdate: async () => null,
  onProgress: async () => () => {},
  stepsView: async () => ({ on: false, started: false, last: 0 }),
  stepsRead: async () => null,
  createBackup: no, restoreBackup: no, openBackups: no, installUpdate: no, goBack: no,
  syncSignIn: no, syncCancel: no, syncStart: no, syncChange: no, syncRemove: no,
  stepsShortcut: no, stepsCodes: no, stepsSaved: no, phoneCodes: no,
};
