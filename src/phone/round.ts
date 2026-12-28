import type { Change, Device, Log, Notes } from './log';

/** One round of syncing. This is `round` in `src-tauri/src/sync.rs`, where the files and the rules are described. */

export type Why = 'offline' | 'signin' | 'full' | 'other';
export class Trouble extends Error {
  constructor(public why: Why, text = '') {
    super(text);
  }
}
export interface DriveFile {
  id: string;
  name: string;
  md5: string;
}
export interface Remote {
  list(): Promise<DriveFile[]>;
  get(id: string): Promise<string>;
  /** Writes over a file, or makes a new one when there is no id. */
  put(id: string | null, name: string, body: string): Promise<DriveFile>;
}

const FORMAT = 1;
export const FULL = 200_000;
const HELLO = 10 * 60_000;

type Kind = { is: 'device'; id: string } | { is: 'changes'; device: string; module: string; part: number };
export function kindOf(name: string): Kind | null {
  const d = /^device-(.+)\.json$/.exec(name);
  if (d) return { is: 'device', id: d[1] };
  const c = /^changes-([^-]*)-(.+)-(\d+)\.json$/.exec(name);
  return c && Number(c[3]) > 0 ? { is: 'changes', device: c[1], module: c[2], part: Number(c[3]) } : null;
}

/** Null means it comes from a newer version of the app. */
function read<T>(file: DriveFile, body: string): T | null {
  try {
    const value = JSON.parse(body) as T & { format: number };
    if (typeof value !== 'object' || value === null) throw 0;
    return value.format > FORMAT ? null : value;
  } catch {
    throw new Trouble('other', `The file ${file.name} in Google Drive could not be read.`);
  }
}
const deviceOf = (d: Partial<Device>): Device => ({
  format: FORMAT, id: '', name: '', app: '', joined: 0, synced: 0, skip: [], was: [], asked: 0, asks: {}, removed: [], left: false, ...d,
});

export async function round(log: Log, remote: Remote, app: string): Promise<{ changed: boolean; removed: boolean }> {
  let changed = false, newer = false, unreadable: Trouble | null = null;
  const files = await remote.list();
  const me = log.notes.device;
  const mine = (f: DriveFile) => { const k = kindOf(f.name); return k?.is === 'device' && k.id === me; };

  // The folder was deleted: put our copy back.
  if (log.notes.hello > 0 && !files.some(mine)) await log.sendAllAgain({ hello: 0 });
  for (const { module, part } of log.parts()) {
    const there = files.some((f) => { const k = kindOf(f.name); return k?.is === 'changes' && k.device === me && k.module === module && k.part === part; });
    if (!there) await log.lostPart(module, part);
  }

  // What the other devices say about themselves, and ask of this one.
  const others: Notes['others'] = Object.fromEntries(Object.entries(log.notes.others).filter(([id]) => files.some((f) => f.id === id)));
  for (const f of files) {
    const k = kindOf(f.name);
    if (k?.is !== 'device' || k.id === me || others[f.id]?.md5 === f.md5) continue;
    const body = await remote.get(f.id);
    try {
      const device = read<Partial<Device>>(f, body);
      if (device) others[f.id] = { md5: f.md5, device: deviceOf(device) };
      else newer = true;
    } catch (e) {
      unreadable = e as Trouble;
    }
  }
  const all = Object.values(others).map((o) => o.device);
  await log.note((c) => {
    const ask = all.flatMap((d) => d.asks[me] ?? []).sort((a, b) => b.at - a.at)[0];
    return { others, ...(ask && ask.at > c.asked ? { name: ask.name, skip: ask.skip, asked: ask.at, dirty: true } : {}) };
  });
  if (all.some((d) => d.removed.includes(me))) return { changed, removed: true };

  // Fetch. A module this phone does not keep is never downloaded.
  for (const f of files) {
    const k = kindOf(f.name);
    if (k?.is !== 'changes' || log.notes.skip.includes(k.module) || log.notes.seen[f.id]?.md5 === f.md5) continue;
    const body = await remote.get(f.id);
    try {
      const file = read<{ changes: Change[] }>(f, body);
      if (file) changed = (await log.merge(file.changes.filter((c) => c.module === k.module), k.device === me ? k.part : 0, f.id, { md5: f.md5, module: k.module })) > 0 || changed;
      else newer = true;
    } catch (e) {
      if (!(e instanceof Trouble)) throw e;
      unreadable = e;
    }
  }

  // Send.
  let sent = false;
  for (const module of log.unsentModules()) {
    await send(log, remote, files, me, module);
    sent = true;
  }
  for (const module of log.notes.skip) changed = (await log.removeModule(module)) || changed;

  // Say hello last, so that the time in it means that everything before it arrived.
  const at = Date.now();
  const c = log.notes;
  await log.note(() => ({ newer, last: at, dirty: false }));
  if (c.dirty || sent || changed || at - c.hello >= HELLO) {
    try {
      await hello(log, remote, files.find(mine), app, at, false);
      await log.note(() => ({ hello: at }));
    } catch (e) {
      await log.note(() => ({ dirty: true }));
      throw e;
    }
  }
  if (unreadable) throw unreadable;
  return { changed, removed: false };
}

export function hello(log: Log, remote: Remote, old: DriveFile | undefined, app: string, at: number, left: boolean) {
  const { device, name, joined, skip, was, asked } = log.notes;
  return remote.put(old?.id ?? null, `device-${device}.json`, JSON.stringify(deviceOf({ id: device, name, app, joined, synced: at, skip, was, asked, left }), null, 2));
}

async function send(log: Log, remote: Remote, files: DriveFile[], me: string, module: string) {
  const ours = files
    .flatMap((file) => { const k = kindOf(file.name); return k?.is === 'changes' && k.device === me && k.module === module ? [{ part: k.part, file }] : []; })
    .sort((a, b) => a.part - b.part);
  for (;;) {
    const waiting = log.changes(module, null);
    if (!waiting.length) return;
    // Only add to a file whose contents we know. Otherwise something in it would be lost.
    const last = ours.at(-1);
    const held = last && log.notes.seen[last.file.id]?.md5 === last.file.md5 ? log.changes(module, last.part) : [];
    const text = (c: Change & { part?: unknown }) => { const { part: _, ...rest } = c; return JSON.stringify(rest); };
    let total = held.reduce((n, c) => n + text(c).length + 1, 0);
    const add = total > 0 && total < FULL ? last : undefined;
    if (!add) total = 0;
    const lines = add ? held.map(text) : [];
    const fresh: string[] = [];
    for (const c of waiting) {
      const line = text(c);
      lines.push(line);
      fresh.push(c.id);
      total += line.length + 1;
      if (total >= FULL) break;
    }
    const part = add?.part ?? (last?.part ?? 0) + 1;
    const about = JSON.stringify({ format: FORMAT, device: me, module }).slice(0, -1);
    const file = await remote.put(add?.file.id ?? null, `changes-${me}-${module}-${String(part).padStart(3, '0')}.json`, `${about},"changes":[${lines.join(',')}]}`);
    await log.sent(fresh, part, file.id, { md5: file.md5, module });
    if (add) ours.pop();
    ours.push({ part, file });
  }
}
