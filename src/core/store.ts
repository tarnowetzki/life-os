import { useSyncExternalStore } from 'react';
import { backend, type Saved, type Write } from './backend';

/**
 * Everything the screens read comes from here. Edits show at once and are then written to disk;
 * if that fails, the screen goes back to what is really saved and says so.
 */
class Store {
  private records = new Map<string, Saved>();
  private listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private lists = new Map<string, unknown[]>();
  private edits = 0;
  version = 0;
  error: string | null = null;

  private key = (module: string, kind: string, id: string) => `${module}/${kind}/${id}`;

  private changed() {
    this.version++;
    this.lists.clear();
    this.listeners.forEach((fn) => fn());
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  async load() {
    const all = await backend.load();
    this.records = new Map(all.map((r) => [this.key(r.module, r.kind, r.id), r]));
    this.changed();
  }

  /** Shows what syncing brought in. */
  reload(): Promise<void> {
    // Wait for our own writes, or an edit on its way to the disk would seem to be undone.
    this.queue = this.queue.then(async () => {
      const edits = this.edits;
      const all = await backend.load().catch(() => null);
      if (!all) return;
      if (edits !== this.edits) return void this.reload();
      this.records = new Map(all.map((r) => [this.key(r.module, r.kind, r.id), r]));
      this.changed();
    });
    return this.queue;
  }

  /** Something the screens show has changed, though no record did. */
  touch = () => this.changed();

  /** Whether a newer version of the app wrote records that this one can't show. */
  hasNewer(known: Record<string, number>): boolean {
    return [...this.records.values()].some((r) => r.schema > (known[r.module] ?? (r.module === 'core' ? 1 : 0)));
  }

  /** Records written by a newer version of a module are left alone, not guessed at. */
  list<T>(module: string, kind: string, schema: number): (T & { id: string })[] {
    const k = `${module}/${kind}/${schema}`;
    let out = this.lists.get(k);
    if (!out) {
      out = [...this.records.values()]
        .filter((r) => r.module === module && r.kind === kind && r.schema <= schema)
        .map((r) => ({ ...(r.data as object), id: r.id }));
      this.lists.set(k, out);
    }
    return out as (T & { id: string })[];
  }

  get<T>(module: string, kind: string, id: string): T | undefined {
    return this.records.get(this.key(module, kind, id))?.data as T | undefined;
  }

  save(writes: Write[]): Promise<void> {
    this.edits++;
    for (const w of writes) {
      const k = this.key(w.module, w.kind, w.id);
      if (w.data === null) this.records.delete(k);
      else this.records.set(k, w);
    }
    this.changed();
    // One at a time, so edits reach the disk in the order they were made.
    this.queue = this.queue.then(async () => {
      try {
        await backend.save(writes);
      } catch (e) {
        await this.load().catch(() => {});
        this.fail(`That change could not be saved: ${message(e)}`);
      }
    });
    return this.queue;
  }

  fail(text: string | null) {
    this.error = text;
    this.changed();
  }
}

export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const store = new Store();
export const newId = () => crypto.randomUUID();

/** Makes a component redraw whenever saved data changes. */
export const useStore = () => {
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
};
