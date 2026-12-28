import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface Saved {
  module: string;
  kind: string;
  id: string;
  data: unknown;
  schema: number;
}
export type Write = Saved; // data is null to delete
export interface BackupInfo {
  name: string;
  reason: string;
  taken: string;
  bytes: number;
}
export interface UpdateInfo {
  version: string;
  notes: string | null;
  skipped: boolean;
}
export interface VersionInfo {
  current: string;
  previous: string | null;
}

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'signin' | 'full' | 'problem';
export interface SyncDevice {
  id: string;
  name: string;
  me: boolean;
  /** Milliseconds since 1970, 0 for never. */
  synced: number;
  /** Modules it does not keep. */
  skip: string[];
  phone: boolean;
}
export interface Version {
  /** Null means deleted. */
  data: unknown;
  device: string;
  at: number;
}
/** An entry that two devices changed without having seen each other's change. */
export interface Clash {
  module: string;
  kind: string;
  record: string;
  schema: number;
  now: Version;
  other: Version;
}
export interface SyncView {
  available: boolean;
  on: boolean;
  status: SyncStatus;
  problem: string;
  waiting: number;
  last: number;
  account: string;
  names: Record<string, string>;
  devices: SyncDevice[];
  skip: string[];
  older: Clash[];
  newer: boolean;
  /** Minutes this computer's clock is ahead, when that is a lot. */
  clock: number | null;
  gone: boolean;
}
export const NOT_SYNCING: SyncView = {
  available: true, on: false, status: 'synced', problem: '', waiting: 0, last: 0, account: '', names: {}, devices: [], skip: [], older: [], newer: false, clock: null, gone: false,
};
export interface StepsView {
  on: boolean;
  /** The codes were shown, so a first file may come in. */
  started: boolean;
  last: number;
}
/** A square code for a phone camera: its width in blocks, and an SVG path. */
export interface Code {
  size: number;
  path: string;
}
export interface Found {
  before: [name: string, synced: number] | null;
  entries: number;
  done: boolean;
}

export interface Backend {
  load(): Promise<Saved[]>;
  save(writes: Write[]): Promise<void>;
  listBackups(): Promise<BackupInfo[]>;
  createBackup(): Promise<BackupInfo>;
  restoreBackup(name: string): Promise<void>;
  openBackups(): Promise<void>;
  versionInfo(): Promise<VersionInfo>;
  checkUpdate(): Promise<UpdateInfo | null>;
  installUpdate(): Promise<void>;
  goBack(): Promise<void>;
  onProgress(fn: (percent: number) => void): Promise<() => void>;
  syncView(): Promise<SyncView>;
  /** Answers null when it was cancelled. */
  syncSignIn(): Promise<Found | null>;
  syncCancel(): Promise<void>;
  syncStart(name: string, skip: string[], add: boolean): Promise<void>;
  syncNow(): Promise<void>;
  syncChange(id: string, name: string, skip: string[]): Promise<void>;
  syncRemove(id: string): Promise<void>;
  syncSignOut(): Promise<void>;
  stepsView(): Promise<StepsView>;
  /** Where a phone finds the ready-made shortcut. */
  stepsShortcut(): Promise<Code>;
  /** The key is as good as a password for Life OS's files, so only show it when asked. */
  stepsCodes(): Promise<{ key: Code; address: Code }>;
  /** For the phone version: where to find it, and the key it needs. */
  phoneCodes(): Promise<{ page: Code; key: Code; address: string }>;
  stepsRead(): Promise<{ text: string; written: number; md5: string } | null>;
  stepsSaved(md5: string, written: number): Promise<void>;
  /** `changed` means that entries may have changed too, not just the status. */
  onSync(fn: (changed: boolean) => void): Promise<() => void>;
}

const app: Backend = {
  load: () => invoke('load'),
  save: (writes) => invoke('save', { writes }),
  listBackups: () => invoke('list_backups'),
  createBackup: () => invoke('create_backup'),
  restoreBackup: (name) => invoke('restore_backup', { name }),
  openBackups: () => invoke('open_backups'),
  versionInfo: () => invoke('version_info'),
  checkUpdate: () => invoke('check_update'),
  installUpdate: () => invoke('install_update'),
  goBack: () => invoke('go_back'),
  onProgress: (fn) => listen<number>('update-progress', (e) => fn(e.payload)),
  syncView: () => invoke('sync_view'),
  syncSignIn: () => invoke('sync_sign_in'),
  syncCancel: () => invoke('sync_cancel'),
  syncStart: (name, skip, add) => invoke('sync_start', { name, skip, add }),
  syncNow: () => invoke('sync_now'),
  syncChange: (id, name, skip) => invoke('sync_change', { id, name, skip }),
  syncRemove: (id) => invoke('sync_remove', { id }),
  syncSignOut: () => invoke('sync_sign_out'),
  stepsView: () => invoke('steps_view'),
  stepsRead: () => invoke('steps_read'),
  stepsShortcut: () => invoke('steps_shortcut'),
  stepsCodes: () => invoke('steps_codes'),
  phoneCodes: () => invoke('phone_codes'),
  stepsSaved: (md5, written) => invoke('steps_saved', { md5, written }),
  onSync: (fn) => listen<boolean>('sync', (e) => fn(e.payload)),
};

/** Stands in for the app while working on the screens in a browser. Nothing here ships as storage. */
function browser(): Backend {
  const key = 'lifeos-dev';
  const read = (): Saved[] => JSON.parse(localStorage.getItem(key) ?? '[]');
  const only = async (): Promise<never> => {
    throw new Error('This only works in the installed app.');
  };
  return {
    load: async () => read(),
    save: async (writes) => {
      const all = new Map(read().map((r) => [`${r.module}/${r.kind}/${r.id}`, r]));
      for (const w of writes) {
        const k = `${w.module}/${w.kind}/${w.id}`;
        if (w.data === null) all.delete(k);
        else all.set(k, w);
      }
      localStorage.setItem(key, JSON.stringify([...all.values()]));
    },
    listBackups: async () => [],
    createBackup: only,
    restoreBackup: only,
    openBackups: only,
    versionInfo: async () => ({ current: 'dev', previous: null }),
    checkUpdate: async () => null,
    installUpdate: only,
    goBack: only,
    onProgress: async () => () => {},
    syncView: async () => NOT_SYNCING,
    syncSignIn: only,
    syncCancel: async () => {},
    syncStart: only,
    syncNow: only,
    syncChange: only,
    syncRemove: only,
    syncSignOut: only,
    stepsView: async () => ({ on: false, started: false, last: 0 }),
    stepsShortcut: only,
    stepsCodes: only,
    phoneCodes: only,
    stepsRead: async () => null,
    stepsSaved: only,
    onSync: async () => () => {},
  };
}

export let backend: Backend = isTauri() ? app : browser();
/** The phone version brings its own. */
export const setBackend = (b: Backend) => { backend = b; };
