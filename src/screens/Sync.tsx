import { useEffect, useState, type ReactNode } from 'react';
import { backend, type Clash, type Code, type Found, type SyncDevice, type Version } from '../core/backend';
import { when } from '../core/dates';
import type { Described } from '../core/modules';
import { message, store } from '../core/store';
import { statusText, sync } from '../core/sync';
import { MODULES } from '../modules';
import { describe as describeTodo, SCHEMA as TODO_SCHEMA } from '../todo/data';
import { Dialog, Panel, Square } from '../ui/parts';

function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  return when(at);
}

/** The newest format this version of the app can read, per module. */
const KNOWN = { todo: TODO_SCHEMA, ...Object.fromEntries(MODULES.map((m) => [m.id, m.built?.schema ?? 0])) };

export function StatusLight() {
  const text = statusText(sync.view);
  return <span className={`light ${text === 'Synced' ? '' : text === 'Syncing' ? 'busy' : 'wait'}`} />;
}

const Laptop = () => (
  <svg viewBox="0 0 30 22" fill="none" stroke="#7fe3d1" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M5 2H25V15H5ZM1 19H29" /></svg>
);
const Phone = () => (
  <svg viewBox="0 0 30 26" fill="none" stroke="#7fe3d1" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M9 2H21V24H9ZM13 20H17" /></svg>
);

type Open =
  | { is: 'phone' }
  | { is: 'browser' }
  | { is: 'name'; found: Found }
  | { is: 'copy'; second: boolean; done: boolean }
  | { is: 'older' | 'options' }
  | { is: 'device'; device: SyncDevice };

export function SyncPanel({ refreshBackups }: { refreshBackups: () => void }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState('');
  const [, tick] = useState(0);
  const v = sync.view;
  const close = () => setOpen(null);

  // Keeps "2 minutes ago" true while the page stays open.
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const attempt = async (job: () => Promise<unknown>) => {
    try {
      await job();
    } catch (e) {
      store.fail(message(e));
    }
  };

  const signIn = async () => {
    setNote('');
    setOpen({ is: 'browser' });
    try {
      const found = await backend.syncSignIn();
      if (!found) return;
      setOpen(found.done ? null : { is: 'name', found });
    } catch (e) {
      close();
      store.fail(message(e));
    }
  };

  const start = async (name: string, skip: string[], add: boolean, second: boolean) => {
    setOpen({ is: 'copy', second, done: false });
    try {
      await backend.syncStart(name, skip, add);
      setOpen({ is: 'copy', second, done: true });
    } catch (e) {
      close();
      store.fail(message(e));
    }
    refreshBackups();
  };

  const syncNow = async () => {
    setNote('Syncing…');
    await attempt(backend.syncNow);
    await backend.syncView().then((now) => setNote(now.status === 'synced' ? 'Everything is synced.' : ''), () => setNote(''));
  };

  const waiting = v.waiting
    ? `${v.waiting} change${v.waiting === 1 ? ' is' : 's are'} saved on this computer`
    : 'Everything you add is saved on this computer';
  const go = v.waiting === 1 ? 'goes' : 'go';
  const trouble = {
    synced: null,
    syncing: null,
    offline: { title: 'No internet', text: `Keep going as normal. ${waiting} and ${v.waiting ? go : 'goes'} out by ${v.waiting > 1 ? 'themselves' : 'itself'} when you are back online.`, act: '', run: syncNow },
    signin: { title: 'Google wants you to sign in again', text: `Nothing is lost. ${waiting} and ${v.waiting ? go : 'goes'} out once you have signed in.`, act: 'Sign in with Google', run: signIn },
    full: { title: 'Your Google Drive is full', text: `Nothing is lost. ${waiting}. Free up some space in that Google account, then try again.`, act: 'Try again', run: syncNow },
    problem: { title: 'Syncing did not work', text: `Nothing is lost. ${waiting}. Life OS keeps trying by itself.`, act: 'Try again', run: syncNow },
  }[v.status];

  if (!v.on) {
    return (
      <Panel className="wide" title="Sync" side="Off">
        {v.gone && <div className="notice" role="status"><div className="grow"><b>This computer was removed from syncing</b><p>That was done on another of your computers. Everything on this one is still here.</p></div></div>}
        <p className="prose"><b>Use Life OS on more than one computer.</b> Your entries travel through your own Google Drive, and every computer keeps a full copy that works without internet.</p>
        <p className="muted prose">Already using it on another computer? Sign in with the same Google account and your entries appear here. Life OS can only see the files it makes itself, not the rest of your Drive.</p>
        <div className="panel-foot">
          {v.available
            ? <button className="primary" onClick={() => void signIn()}>Sign in with Google</button>
            : <p className="muted small">This copy of Life OS was built without syncing.</p>}
        </div>
        {open?.is === 'browser' && <BrowserStep close={close} />}
        {open?.is === 'name' && <NameStep found={open.found} close={() => { void backend.syncCancel(); close(); }} start={start} />}
      </Panel>
    );
  }

  return (
    <Panel className="wide" title="Sync" side={!v.last ? '' : trouble ? `Last synced ${when(v.last)}` : `Synced ${ago(v.last)}`}>
      {trouble && (
        <div className="notice" role="status">
          <div className="grow"><b>{trouble.title}</b><p>{trouble.text}</p>{v.problem && <small className="block">{v.problem}</small>}</div>
          {trouble.act && <button className="primary" onClick={() => void trouble.run()}>{trouble.act}</button>}
        </div>
      )}
      {(v.newer || store.hasNewer(KNOWN)) && <div className="notice" role="status"><div className="grow"><b>Update Life OS here to see everything</b><p>Another computer has a newer version. Its new entries are safe, but this version can't show all of them yet.</p></div></div>}
      {v.clock !== null && <div className="notice" role="status"><div className="grow"><b>The clock on this computer is wrong</b><p>It is about {spell(Math.abs(v.clock))} {v.clock > 0 ? 'ahead' : 'behind'}. Set it right in Windows, or older changes may count as newer ones.</p></div></div>}
      <div>
        {v.devices.map((d) => (
          <div className="device" key={d.id}>
            {d.phone ? <Phone /> : <Laptop />}
            <div className="grow">
              <b>{d.name}</b>
              <small>{d.me ? 'This computer' : d.synced ? `Synced ${ago(d.synced)}` : 'Not synced yet'}{d.skip.length ? `. Keeps ${MODULES.length - d.skip.length} of ${MODULES.length} modules` : ''}</small>
            </div>
            <button className="link" aria-label={`Manage ${d.name}`} onClick={() => setOpen({ is: 'device', device: d })}>Manage</button>
          </div>
        ))}
      </div>
      <div className="panel-foot">
        <button className="primary" disabled={v.status === 'syncing' || v.status === 'signin'} onClick={() => void syncNow()}>Sync now</button>
        <button className="quiet" onClick={() => setOpen({ is: 'phone' })}>Add a phone</button>
        <button className="quiet" onClick={() => setOpen({ is: 'older' })}>Older versions{v.older.length ? ` (${v.older.length})` : ''}</button>
        <button className="quiet" onClick={() => setOpen({ is: 'options' })}>Options</button>
        <span aria-live="polite">{note}</span>
      </div>
      {open?.is === 'browser' && <BrowserStep close={close} />}
      {open?.is === 'copy' && <CopyStep second={open.second} done={open.done} close={close} />}
      {open?.is === 'phone' && <AddPhone close={close} />}
      {open?.is === 'older' && <Older clashes={v.older} names={v.names} close={close} />}
      {open?.is === 'options' && (
        <Dialog title="Sync options" onClose={close}>
          <div className="row">
            <div className="grow"><b>{v.account}</b><small>Files are in the Life OS folder of this Google Drive</small></div>
            <button className="quiet" onClick={() => { close(); setNote(''); void attempt(backend.syncSignOut); }}>Sign out</button>
          </div>
          <p className="muted small">Signing out stops syncing here. Your entries stay on this computer.</p>
          <div className="form-foot"><button className="primary" onClick={close}>Done</button></div>
        </Dialog>
      )}
      {open?.is === 'device' && <Device device={open.device} close={close} attempt={attempt} say={setNote} />}
    </Panel>
  );
}

function AddPhone({ close }: { close: () => void }) {
  const [codes, setCodes] = useState<{ page: Code; key: Code; address: string } | null>(null);
  const [second, setSecond] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { backend.phoneCodes().then(setCodes, (e) => setProblem(message(e))); }, []);
  const step = (text: ReactNode, code: Code, name: string) => <>{text}<Square code={code} name={name} /></>;
  return (
    <Dialog title="Add a phone" big onClose={close}>
      <p className="muted">Step {second ? 2 : 1} of 2</p>
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      {codes && (second
        ? step(<><p>In Life OS on your phone, tap Scan the code and point it here.</p><p className="muted small">This key can read and change your Life OS entries, but nothing else in your Google Drive. Never share it or a picture of it.</p></>, codes.key, 'The key for your phone')
        : step(<><p>Scan this with your phone's camera and open the page. Then add it to your Home Screen, and open it from there.</p><p className="muted small">Tap the Share button, the square with an arrow, and choose Add to Home Screen. This works in Safari and Chrome.</p></>, codes.page, codes.address))}
      <div className="form-foot">
        {second
          ? <><button className="primary" onClick={close}>Done</button><button className="quiet" onClick={() => setSecond(false)}>Back</button></>
          : <><button className="primary" disabled={!codes} onClick={() => setSecond(true)}>Next</button><button className="quiet" onClick={close}>Cancel</button></>}
      </div>
    </Dialog>
  );
}

const spell = (minutes: number) => (minutes < 120 ? `${minutes} minutes` : minutes < 2880 ? `${Math.round(minutes / 60)} hours` : `${Math.round(minutes / 1440)} days`);

const BrowserStep = ({ close }: { close: () => void }) => (
  <Dialog title="Continue in your browser" onClose={() => { void backend.syncCancel(); close(); }}>
    <p>Your browser has opened Google's own sign-in page. Pick the Google account you want to use for Life OS and allow access.</p>
    <p className="muted">Google will ask about files used with this app. Life OS can only see the files it makes itself, and it never sees your password.</p>
    <div className="form-foot"><button className="quiet" onClick={() => { void backend.syncCancel(); close(); }}>Cancel</button></div>
  </Dialog>
);

function Chips({ skip, change }: { skip: string[]; change: (skip: string[]) => void }) {
  return (
    <div className="choices">
      {MODULES.map((m) => {
        const kept = !skip.includes(m.id);
        return <button type="button" key={m.id} aria-pressed={kept} onClick={() => change(kept ? [...skip, m.id] : skip.filter((id) => id !== m.id))}>{m.name}</button>;
      })}
    </div>
  );
}

function NameStep({ found, close, start }: { found: Found; close: () => void; start: (name: string, skip: string[], add: boolean, second: boolean) => void }) {
  const before = found.before;
  const [name, setName] = useState(before && before[0] !== 'Work laptop' ? 'Work laptop' : 'Home laptop');
  const [choose, setChoose] = useState(false);
  const [skip, setSkip] = useState<string[]>([]);
  const [add, setAdd] = useState(true);
  return (
    <Dialog title={before ? 'We found your Life OS' : 'Name this laptop'} onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) start(name, choose ? skip : [], add, !!before); }}>
        {!before ? <p className="muted">So you can tell your computers apart.</p>
          : before[0] ? <p>Last synced from {before[0]} {ago(before[1])}.</p>
            : <p>This Google Drive already has your entries.</p>}
        <label>Name of this laptop<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        {before && (
          <fieldset>
            <legend>What this laptop keeps</legend>
            <div className="choices">
              <button type="button" aria-pressed={!choose} onClick={() => setChoose(false)}>Everything</button>
              <button type="button" aria-pressed={choose} onClick={() => setChoose(true)}>Let me choose</button>
            </div>
            {choose && <><p className="muted small">Modules you switch off here are never saved on this laptop.</p><Chips skip={skip} change={setSkip} /></>}
          </fieldset>
        )}
        {before && found.entries > 0 && (
          <fieldset>
            <legend>This laptop already has {found.entries} {found.entries === 1 ? 'entry' : 'entries'}</legend>
            <div className="choices">
              <button type="button" aria-pressed={add} onClick={() => setAdd(true)}>Add {found.entries === 1 ? 'it' : 'them'} to the rest</button>
              <button type="button" aria-pressed={!add} onClick={() => setAdd(false)}>Leave {found.entries === 1 ? 'it' : 'them'} out</button>
            </div>
            <p className="muted small">A backup is saved first, either way.</p>
          </fieldset>
        )}
        <div className="form-foot">
          <button className="primary" disabled={!name.trim()}>{before ? 'Bring my entries here' : 'Turn on syncing'}</button>
          <button type="button" className="quiet" onClick={close}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

function CopyStep({ second, done, close }: { second: boolean; done: boolean; close: () => void }) {
  if (!done) {
    return (
      <Dialog title={second ? 'Bringing your entries here' : 'Copying your entries to Google Drive'} onClose={close}>
        <div className="row"><span className="light busy" /><p>This takes a moment. You can keep using Life OS.</p></div>
      </Dialog>
    );
  }
  const text = sync.view.status !== 'synced'
    ? 'Not everything has been copied yet. Life OS keeps trying by itself, and the Sync panel shows what is going on.'
    : second
      ? 'This laptop now has the entries from your other computer. It also works without internet.'
      : 'Install Life OS on your other laptop and sign in there with the same Google account. Your entries will appear by themselves.';
  return (
    <Dialog title="Syncing is on" onClose={close}>
      <p>{text}</p>
      <div className="form-foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

function Device({ device, close, attempt, say }: { device: SyncDevice; close: () => void; attempt: (job: () => Promise<unknown>) => void; say: (note: string) => void }) {
  const [name, setName] = useState(device.name);
  const [skip, setSkip] = useState(device.skip);
  const [sure, setSure] = useState(false);
  const changed = name.trim() !== device.name || skip.join() !== device.skip.join();
  const save = () => {
    close();
    if (!changed) return;
    void attempt(() => backend.syncChange(device.id, name, skip));
    if (!device.me) say(`${name.trim()} takes this over the next time it syncs.`);
  };
  return (
    <Dialog title={device.name} onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) save(); }}>
        <label>Name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        <fieldset>
          <legend>What it keeps</legend>
          <Chips skip={skip} change={setSkip} />
          <p className="muted small">Switch one off and it is no longer saved on that computer, except in backups made there earlier. Your other computers keep it.</p>
        </fieldset>
        {sure && <p>It stops syncing the next time it goes online. The entries already on it stay there. If it was lost or stolen, also remove Life OS from the security page of your Google account.</p>}
        <div className="form-foot">
          <button className="primary" disabled={!name.trim()}>{changed ? 'Save' : 'Done'}</button>
          {!device.me && (sure
            ? <button type="button" className="danger" onClick={() => { close(); say('Removed. It stops syncing the next time it goes online.'); void attempt(() => backend.syncRemove(device.id)); }}>Yes, remove it</button>
            : <button type="button" className="quiet" onClick={() => setSure(true)}>Remove this computer</button>)}
        </div>
      </form>
    </Dialog>
  );
}

/** Both versions in words, leaving out what is the same in both. */
export function differences(now: Described | null, other: Described | null): { now: string; other: string } {
  const words = (mine: Described | null, theirs: Described | null) => {
    if (!mine) return 'Deleted';
    const own = theirs ? mine.facts.filter((f) => !theirs.facts.includes(f)) : [mine.what];
    return own.join(', ');
  };
  const [a, b] = [words(now, other), words(other, now)];
  // An extra fact on one side leaves the other with nothing to say.
  return { now: a || 'Without that', other: b || 'Without that' };
}

function Older({ clashes, names, close }: { clashes: Clash[]; names: Record<string, string>; close: () => void }) {
  const describe = (c: Clash, v: Version): Described | null => {
    if (!v.data) return null;
    const how = c.module === 'todo' ? describeTodo : MODULES.find((m) => m.id === c.module)?.built?.describe;
    return how ? how(c.kind, c.record, v.data) : null;
  };
  const from = (v: Version) => `${names[v.device] ?? 'Another computer'}, ${when(v.at)}`;
  const shown = clashes.filter((c) => c.schema <= (KNOWN[c.module as keyof typeof KNOWN] ?? 0));
  return (
    <Dialog title="Older versions" big onClose={close}>
      <p className="muted">When two computers change the same entry, the newest one counts. The other is kept here for 30 days in case you want it back.</p>
      <div className="versions">
        {!shown.length && <p className="empty">Nothing here. Your computers have not changed the same entry at the same time.</p>}
        {shown.map((c) => {
          const [now, other] = [describe(c, c.now), describe(c, c.other)];
          const text = differences(now, other);
          return (
            <div className="version" key={`${c.module}/${c.kind}/${c.record}/${c.other.at}`}>
              <b>{(now ?? other)?.what}</b>
              <span><span className="kept">{text.now}</span><small>Counts now. {from(c.now)}</small></span>
              <span>{text.other}<small>{from(c.other)}</small></span>
              <button className="quiet" onClick={() => void store.save([{ module: c.module, kind: c.kind, id: c.record, data: c.other.data ?? null, schema: c.schema }])}>Use this one</button>
            </div>
          );
        })}
      </div>
      <div className="form-foot"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}
