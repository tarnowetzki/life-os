import type { Saved, Write } from '../core/backend';

/** One edit, the same as `Change` in `src-tauri/src/db.rs`. */
export interface Change {
  id: string;
  device: string;
  /** Sorts by time, then counter, then device, so every device picks the same winner. */
  stamp: string;
  base: string | null;
  module: string;
  kind: string;
  record: string;
  data: unknown;
  schema: number;
}
/** `part` is the number of our file it is in, 0 when it is in someone else's, and null while it waits to be sent. */
export type Held = Change & { part: number | null };
export interface Seen {
  md5: string;
  module: string;
}
export interface Ask {
  name: string;
  skip: string[];
  at: number;
}
/** What a device says about itself in Drive; see `sync.rs`. */
export interface Device {
  format: number;
  id: string;
  name: string;
  app: string;
  joined: number;
  synced: number;
  skip: string[];
  was: string[];
  asked: number;
  asks: Record<string, Ask>;
  removed: string[];
  left: boolean;
}
/** Everything the phone remembers besides the entries. */
export interface Notes {
  device: string;
  /** What Google asks for to be let in. As good as a password for the Life OS files, so never show or log it. */
  key: Record<string, string> | null;
  account: string;
  name: string;
  joined: number;
  was: string[];
  skip: string[];
  asked: number;
  dirty: boolean;
  hello: number;
  last: number;
  others: Record<string, { md5: string; device: Device }>;
  newer: boolean;
  gone: boolean;
  seen: Record<string, Seen>;
}

const newDevice = () => crypto.randomUUID().replaceAll('-', '');
export const freshNotes = (): Notes => ({
  device: newDevice(), key: null, account: '', name: '', joined: 0, was: [], skip: [], asked: 0, dirty: false, hello: 0, last: 0, others: {}, newer: false, gone: false, seen: {},
});

/** Where it is kept. `write` keeps all of it or none of it. */
export interface Disk {
  read(): Promise<{ held: Held[]; notes: Notes | null }>;
  write(put: Held[], drop: string[], notes: Notes): Promise<void>;
}

interface Edits {
  put?: Held[];
  drop?: string[];
  notes?: Partial<Notes>;
}

const place = (c: { module: string; kind: string }, record: string) => `${c.module}/${c.kind}/${record}`;
const pad = (n: number, length: number) => String(n).padStart(length, '0');

/** The log of every edit. It lives in memory, and only changes there after the disk has it. */
export class Log {
  private held = new Map<string, Held>();
  private newest = new Map<string, Held>();
  private queue: Promise<unknown> = Promise.resolve();
  notes = freshNotes();

  constructor(private disk: Disk) {}

  async open() {
    const { held, notes } = await this.disk.read();
    held.forEach((c) => this.take(c));
    if (notes) this.notes = { ...this.notes, ...notes };
    else await this.disk.write([], [], this.notes);
  }

  private take(c: Held) {
    this.held.set(c.id, c);
    const k = place(c, c.record);
    const old = this.newest.get(k);
    if (!old || c.stamp >= old.stamp) this.newest.set(k, c);
  }

  /** One at a time: works out what changes, writes that down, and then shows it. */
  private change<T>(work: () => Edits & { out?: T }): Promise<T> {
    const run = this.queue.then(async () => {
      const { put = [], drop = [], notes, out } = work();
      const next = notes ? { ...this.notes, ...notes } : this.notes;
      if (put.length || drop.length || notes) await this.disk.write(put, drop, next);
      this.notes = next;
      if (drop.length) {
        drop.forEach((id) => this.held.delete(id));
        const rest = [...this.held.values()];
        this.held.clear();
        this.newest.clear();
        rest.forEach((c) => this.take(c));
      }
      put.forEach((c) => this.take(c));
      return out as T;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  private all = (keep: (c: Held) => boolean) => [...this.held.values()].filter(keep);

  records = (): Saved[] =>
    [...this.newest.values()].filter((c) => c.data !== null).map((c) => ({ module: c.module, kind: c.kind, id: c.record, data: c.data, schema: c.schema }));

  note = (change: (notes: Notes) => Partial<Notes>) => this.change<void>(() => ({ notes: change(this.notes) }));

  save(writes: Write[], now = Date.now()): Promise<void> {
    return this.change<void>(() => {
      // A clock that was set back must never make a new edit look older than an earlier one.
      let [ms, n] = [0, 0];
      for (const c of this.held.values()) {
        const [m, k] = c.stamp.split('-').map(Number);
        if (m > ms || (m === ms && k > n)) [ms, n] = [m, k];
      }
      const { device } = this.notes;
      const bases = new Map<string, string>();
      const put = writes.map((w): Held => {
        if (now > ms) [ms, n] = [now, 0];
        else n++;
        const k = place(w, w.id);
        const stamp = `${pad(ms, 15)}-${pad(n, 6)}-${device}`;
        const base = bases.get(k) ?? this.newest.get(k)?.stamp ?? null;
        bases.set(k, stamp);
        return { id: crypto.randomUUID().replaceAll('-', ''), device, stamp, base, module: w.module, kind: w.kind, record: w.id, data: w.data ?? null, schema: w.schema, part: null };
      });
      return { put };
    });
  }

  /** Takes in a file from Drive, and remembers that it was read. Answers how many edits were new here. */
  merge(changes: Change[], part: number, file: string, seen: Seen): Promise<number> {
    return this.change(() => {
      const put = new Map<string, Held>();
      let out = 0;
      for (const c of changes) {
        const old = this.held.get(c.id);
        if (!old && !put.has(c.id)) out++;
        // One that was waiting is in Drive after all, so it need not be sent.
        if (!old) put.set(c.id, { ...c, base: c.base ?? null, data: c.data ?? null, part });
        else if (old.part === null) put.set(c.id, { ...old, part });
      }
      return { put: [...put.values()], notes: { seen: { ...this.notes.seen, [file]: seen } }, out };
    });
  }

  waiting = () => this.all((c) => c.part === null).length;
  unsentModules = () => [...new Set(this.all((c) => c.part === null).map((c) => c.module))].sort();
  parts = () => [...new Map(this.all((c) => !!c.part).map((c) => [`${c.module}/${c.part}`, { module: c.module, part: c.part! }])).values()];
  changes = (module: string, part: number | null): Held[] =>
    this.all((c) => c.module === module && c.part === part).sort((a, b) => (a.stamp < b.stamp ? -1 : 1));

  /** Marks edits as being in one of our files. */
  sent(ids: string[], part: number, file: string, seen: Seen) {
    return this.change<void>(() => ({
      put: ids.flatMap((id) => (this.held.has(id) ? [{ ...this.held.get(id)!, part }] : [])),
      notes: { seen: { ...this.notes.seen, [file]: seen } },
    }));
  }

  /** Our file went missing from Drive, so what was in it has to be sent again. */
  lostPart = (module: string, part: number) => this.change<void>(() => ({ put: this.changes(module, part).map((c) => ({ ...c, part: null })) }));

  sendAllAgain = (more: Partial<Notes> = {}) =>
    this.change<void>(() => ({ put: this.all((c) => c.part !== null).map((c) => ({ ...c, part: null })), notes: { ...more, seen: {} } }));

  /** Starts syncing under a new name in the log, and keeps what is here. */
  join = (notes: Pick<Notes, 'key' | 'account' | 'name'>) =>
    this.sendAllAgain({ ...freshNotes(), ...notes, was: [...this.notes.was, this.notes.device], joined: Date.now() });

  /** Takes a module off this phone, once everything in it has been sent. */
  removeModule(module: string): Promise<boolean> {
    return this.change(() => {
      const all = this.all((c) => c.module === module);
      const gone = all.length > 0 && all.every((c) => c.part !== null);
      const seen = Object.fromEntries(Object.entries(this.notes.seen).filter(([, s]) => s.module !== module));
      return { drop: gone ? all.map((c) => c.id) : [], notes: { seen }, out: gone };
    });
  }

  /** Leaves nothing of Life OS on this phone. */
  wipe = () => this.change<void>(() => ({ drop: [...this.held.keys()], notes: freshNotes() }));
}

/** The phone's own storage. */
export function phoneDisk(name = 'lifeos'): Disk {
  let db: Promise<IDBDatabase> | undefined;
  const open = () =>
    (db ??= new Promise<IDBDatabase>((done, fail) => {
      const ask = indexedDB.open(name, 1);
      ask.onupgradeneeded = () => {
        ask.result.createObjectStore('changes', { keyPath: 'id' });
        ask.result.createObjectStore('notes');
      };
      ask.onsuccess = () => {
        // iOS can close it while the app sleeps. The next use opens it again.
        ask.result.onclose = () => { db = undefined; };
        done(ask.result);
      };
      ask.onerror = () => { db = undefined; fail(ask.error); };
    }));
  const run = async <T>(mode: IDBTransactionMode, work: (t: IDBTransaction) => () => T): Promise<T> => {
    const go = async () => {
      const t = (await open()).transaction(['changes', 'notes'], mode, { durability: 'strict' });
      return new Promise<T>((done, fail) => {
        const out = work(t);
        t.oncomplete = () => done(out());
        t.onabort = () => fail(t.error);
      });
    };
    try {
      return await go();
    } catch (e) {
      if ((e as DOMException)?.name !== 'InvalidStateError') throw e;
      db = undefined;
      return go();
    }
  };
  return {
    read: () => run('readonly', (t) => {
      const held = t.objectStore('changes').getAll() as IDBRequest<Held[]>;
      const notes = t.objectStore('notes').get('notes') as IDBRequest<Notes | undefined>;
      return () => ({ held: held.result, notes: notes.result ?? null });
    }),
    write: (put, drop, notes) => run('readwrite', (t) => {
      const changes = t.objectStore('changes');
      drop.forEach((id) => changes.delete(id));
      put.forEach((c) => changes.put(c));
      t.objectStore('notes').put(notes, 'notes');
      return () => undefined;
    }),
  };
}
