import { backend, NOT_SYNCING, type SyncView } from './backend';
import { message, store } from './store';

/** What the app knows about syncing. Screens that use `useStore` redraw when it changes. */
export const sync = { view: NOT_SYNCING as SyncView };

export async function refreshSync() {
  sync.view = await backend.syncView();
  store.touch();
}

export async function startSync() {
  await backend.onSync((changed) => {
    if (changed) void store.reload();
    refreshSync().catch((e) => store.fail(message(e)));
  });
  await refreshSync();
}

export function statusText({ status, waiting }: SyncView): string {
  if (status === 'offline') return waiting ? `Offline, ${waiting} waiting` : 'Offline';
  if (status === 'signin') return 'Sign in again';
  if (status === 'full') return 'Drive is full';
  if (status === 'problem') return 'Not syncing';
  return status === 'syncing' || waiting ? 'Syncing' : 'Synced';
}
