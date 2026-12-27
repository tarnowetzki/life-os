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
  };
}

export const backend: Backend = isTauri() ? app : browser();
