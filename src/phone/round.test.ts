import { expect, test } from 'vitest';
import { readKey } from './drive';
import { Log, type Disk, type Held, type Notes } from './log';
import { FULL, kindOf, round, Trouble, type DriveFile, type Remote } from './round';

/** A disk in memory, which forgets everything that `write` did not get. */
function memory(): Disk & { fail: boolean } {
  const held = new Map<string, Held>();
  let notes: Notes | null = null;
  return {
    fail: false,
    read: async () => structuredClone({ held: [...held.values()], notes }),
    async write(put, drop, n) {
      if (this.fail) throw new Error('no space');
      drop.forEach((id) => held.delete(id));
      put.forEach((c) => held.set(c.id, structuredClone(c)));
      notes = structuredClone(n);
    },
  };
}
class Folder implements Remote {
  files = new Map<string, { name: string; body: string }>();
  gets: string[] = [];
  /** Fails after this many more writes. With `arrives` the write gets there but the answer is lost. */
  fail: { left: number; arrives: boolean } | null = null;
  private next = 0;
  private show = (id: string): DriveFile => ({ id, name: this.files.get(id)!.name, md5: this.files.get(id)!.body });
  list = async () => [...this.files.keys()].map(this.show);
  get = async (id: string) => { this.gets.push(this.files.get(id)!.name); return this.files.get(id)!.body; };
  async put(id: string | null, name: string, body: string) {
    let lost = false;
    if (this.fail && this.fail.left-- === 0) {
      lost = this.fail.arrives;
      this.fail = null;
      if (!lost) throw new Trouble('offline');
    }
    const at = id ?? `f${++this.next}`;
    this.files.set(at, { name, body });
    if (lost) throw new Trouble('offline');
    return this.show(at);
  }
}
let clock = 1_800_000_000_000;
async function device(disk = memory()) {
  const log = new Log(disk);
  await log.open();
  return log;
}
const put = (log: Log, module: string, id: string, data: unknown) => log.save([{ module, kind: 'k', id, data, schema: 1 }], (clock += 10));
const all = (log: Log) => log.records().map((r) => `${r.module}/${r.id}=${JSON.stringify(r.data)}`).sort();
const sync = (log: Log, f: Folder) => round(log, f, 'test');

test('edits travel both ways and end up equal', async () => {
  const [a, b, f] = [await device(), await device(), new Folder()];
  await put(a, 'gym', 'x', 1);
  await put(b, 'gym', 'y', 2);
  await put(b, 'todo', 'z', 3);
  await sync(a, f);
  expect((await sync(b, f)).changed).toBe(true);
  expect((await sync(a, f)).changed).toBe(true);
  expect(all(a)).toEqual(['gym/x=1', 'gym/y=2', 'todo/z=3']);
  expect(all(b)).toEqual(all(a));
  await put(a, 'gym', 'x', null);
  await put(b, 'gym', 'y', 5);
  for (const d of [a, b, a]) await sync(d, f);
  expect(all(a)).toEqual(['gym/y=5', 'todo/z=3']);
  expect(all(b)).toEqual(all(a));
  await sync(b, f);
  f.gets = [];
  const before = structuredClone([...f.files]);
  expect(await sync(a, f)).toEqual({ changed: false, removed: false });
  expect([...f.files]).toEqual(before);
  expect(f.gets.every((n) => n.startsWith('device-'))).toBe(true);
});

test('stopping anywhere loses nothing and doubles nothing', async () => {
  for (const arrives of [false, true]) for (let left = 0; left < 6; left++) {
    const disk = memory();
    const [b, f] = [await device(), new Folder()];
    let a = await device(disk);
    await put(a, 'gym', 'x', 1);
    await sync(a, f);
    await put(a, 'gym', 'x', 2);
    await put(a, 'todo', 't', 1);
    f.fail = { left, arrives };
    await sync(a, f).catch(() => {});
    f.fail = null;
    // The phone was restarted in between.
    a = await device(disk);
    await put(a, 'gym', 'y', 3);
    await sync(a, f);
    await sync(b, f);
    expect(all(a)).toEqual(['gym/x=2', 'gym/y=3', 'todo/t=1']);
    expect(all(b)).toEqual(all(a));
    expect(a.waiting()).toBe(0);
    const ids = [...f.files.values()].filter((x) => x.name.startsWith('changes-')).flatMap((x) => (JSON.parse(x.body) as { changes: Held[] }).changes.map((c) => c.id));
    expect([ids.length, new Set(ids).size]).toEqual([4, 4]);
  }
});

test('a deleted folder is put back', async () => {
  const [a, b, c, f] = [await device(), await device(), await device(), new Folder()];
  await put(a, 'gym', 'x', 1);
  await put(b, 'gym', 'y', 1);
  for (const d of [a, b, a]) await sync(d, f);
  f.files.clear();
  await sync(a, f);
  await sync(c, f);
  expect(all(c)).toEqual(['gym/x=1', 'gym/y=1']);
});

test('a module that is not kept is sent, then taken off, and comes back', async () => {
  const [a, b, f] = [await device(), await device(), new Folder()];
  await put(a, 'money', 'x', 1);
  await sync(a, f);
  await put(b, 'money', 'y', 2);
  await b.note(() => ({ skip: ['money'] }));
  await sync(b, f);
  expect(all(b)).toEqual([]);
  expect(f.gets.some((n) => n.includes('money'))).toBe(false);
  await b.note(() => ({ skip: [] }));
  await sync(b, f);
  await sync(a, f);
  expect(all(b)).toEqual(['money/x=1', 'money/y=2']);
  expect(all(a)).toEqual(all(b));
});

test('it can be renamed and removed from another device', async () => {
  const [b, f] = [await device(), new Folder()];
  const says = (more: object) => f.files.set('d', { name: 'device-laptop.json', body: JSON.stringify({ format: 1, id: 'laptop', ...more }) });
  says({ asks: { [b.notes.device]: { name: 'Mobile', skip: ['money'], at: 5 } } });
  await sync(b, f);
  expect([b.notes.name, b.notes.skip]).toEqual(['Mobile', ['money']]);
  says({ removed: [b.notes.device] });
  expect((await sync(b, f)).removed).toBe(true);
});

test('newer files are left alone, damaged ones are reported, and the rest still syncs', async () => {
  const [a, f] = [await device(), new Folder()];
  f.files.set('n', { name: 'changes-abc-gym-001.json', body: '{"format":2}' });
  await put(a, 'gym', 'x', 1);
  await sync(a, f);
  expect(a.notes.newer).toBe(true);
  f.files.set('n', { name: 'changes-abc-gym-001.json', body: 'damaged' });
  await put(a, 'gym', 'y', 1);
  await expect(sync(a, f)).rejects.toThrow('changes-abc-gym-001.json');
  expect(a.waiting()).toBe(0);
});

test('a long history is split over files', async () => {
  const [a, b, f] = [await device(), await device(), new Folder()];
  await a.save(Array.from({ length: 500 }, (_, n) => ({ module: 'gym', kind: 'k', id: String(n), data: 'x'.repeat(1000), schema: 1 })));
  await sync(a, f);
  expect(f.files.size).toBeGreaterThan(3);
  expect([...f.files.values()].every((x) => x.body.length < FULL + 10_000)).toBe(true);
  await sync(b, f);
  expect(all(b)).toEqual(all(a));
});

test('an edit that could not be stored is not shown', async () => {
  const disk = memory();
  const a = await device(disk);
  await put(a, 'gym', 'x', 1);
  disk.fail = true;
  await expect(put(a, 'gym', 'x', 2)).rejects.toThrow('no space');
  disk.fail = false;
  expect(all(a)).toEqual(['gym/x=1']);
  await put(a, 'gym', 'x', 3);
  expect(all(await device(disk))).toEqual(['gym/x=3']);
});

test('a clock that is set back does not make new edits older', async () => {
  const a = await device();
  await a.save([{ module: 'gym', kind: 'k', id: 'x', data: 1, schema: 1 }], 5000);
  await a.save([{ module: 'gym', kind: 'k', id: 'x', data: 2, schema: 1 }, { module: 'gym', kind: 'k', id: 'x', data: 3, schema: 1 }], 1000);
  expect(all(a)).toEqual(['gym/x=3']);
  const [one, two, three] = a.changes('gym', null);
  expect([two.base, three.base]).toEqual([one.stamp, two.stamp]);
});

test('file names and codes', () => {
  expect(kindOf('changes-ab12-todo-012.json')).toEqual({ is: 'changes', device: 'ab12', module: 'todo', part: 12 });
  expect([kindOf('steps.txt'), kindOf('changes-ab-gym-0.json')]).toEqual([null, null]);
  expect(readKey('https://example.com')).toBeNull();
  expect(readKey('{"client_id":"a","client_secret":"b","refresh_token":"c","more":1}')).toEqual({ client_id: 'a', client_secret: 'b', refresh_token: 'c', grant_type: 'refresh_token' });
});
