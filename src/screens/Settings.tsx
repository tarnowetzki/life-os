import { useEffect, useState } from 'react';
import { backend, type BackupInfo, type VersionInfo } from '../core/backend';
import { GROUP_COLOUR } from '../core/modules';
import { settings } from '../core/settings';
import { message, store, useStore } from '../core/store';
import { sync } from '../core/sync';
import type { Updater } from '../core/useUpdate';
import { MODULES } from '../modules';
import { Bar, Dialog, Panel, Switch } from '../ui/parts';
import { StepsPanel } from './StepsPanel';
import { SyncPanel } from './Sync';

const REASONS: Record<string, string> = {
  manual: 'Made by you',
  daily: 'Automatic, daily',
  'before-update': 'Before an update',
  'before-restore': 'Before restoring',
  'before-upgrade': 'Before a data upgrade',
  'before-going-back': 'Before going back a version',
  'before-sync': 'Before syncing',
};
const when = (taken: string) =>
  new Date(taken).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

export function Settings({ updater }: { updater: Updater }) {
  useStore();
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [version, setVersion] = useState<VersionInfo | null>(null);
  const [ask, setAsk] = useState<{ title: string; text: string; yes: string; go: () => void } | null>(null);
  const [note, setNote] = useState('');
  const { state } = updater;
  const busy = state.step === 'installing' || state.step === 'checking';

  const refresh = () => backend.listBackups().then(setBackups).catch((e) => store.fail(message(e)));
  useEffect(() => {
    void refresh();
    void backend.versionInfo().then(setVersion).catch((e) => store.fail(message(e)));
  }, []);

  const attempt = async (job: () => Promise<unknown>, success: string) => {
    setNote('');
    try {
      await job();
      setNote(success);
    } catch (e) {
      store.fail(message(e));
    }
    await refresh();
  };

  return (
    <div className="columns">
      <SyncPanel refreshBackups={refresh} />
      <StepsPanel />

      <Panel className="wide" title="Modules" side={`Switching one off hides it${sync.view.on ? ' on all your devices' : ''} and keeps its data`}>
        <div className="modules">
          {MODULES.map((m) => (
            <div className="module" key={m.id}>
              <i style={{ background: GROUP_COLOUR[m.group] }} />
              <div className="grow"><b>{m.name}</b><small>{settings.kept(m.id) ? `${m.about}${m.built ? '' : '. Arrives later'}` : 'Not kept on this computer. Change that under Sync, Manage.'}</small></div>
              {settings.kept(m.id) && <Switch on={settings.moduleOn(m.id)} label={m.name} onChange={(on) => void settings.setModule(m.id, on)} />}
            </div>
          ))}
          <div className="module">
            <i style={{ background: GROUP_COLOUR.body }} />
            <div className="grow"><b>Water</b><small>The glass on your Today page</small></div>
            <Switch on={settings.moduleOn('water')} label="Water" onChange={(on) => void settings.setModule('water', on)} />
          </div>
        </div>
      </Panel>

      <Panel title="Updates" side={version && `Version ${version.current}`}>
        <div aria-live="polite">
          {state.step === 'idle' && <p>Life OS checks for updates when it opens, and every half hour after that.</p>}
          {state.step === 'checking' && <p>Checking for updates…</p>}
          {state.step === 'latest' && <p>You have the latest version.</p>}
          {state.step === 'failed' && <p>That didn't work, and nothing was changed. Check your internet connection and try again.<small className="block">{state.reason}</small></p>}
          {state.step === 'available' && <p><b>Version {state.info.version} is ready.</b> {state.info.notes}</p>}
          {state.step === 'installing' && <><p>Downloading. Life OS will close and open again by itself.</p><Bar percent={state.percent} /></>}
        </div>
        <p className="muted small">Your data is backed up before every update.</p>
        <div className="panel-foot">
          {state.step === 'available'
            ? <button className="primary" onClick={() => void updater.install()}>Update now</button>
            : <button className="quiet" disabled={busy} onClick={() => void updater.check()}>Check for updates</button>}
          {version?.previous && (
            <button className="quiet" disabled={busy} onClick={() => setAsk({
              title: `Go back to version ${version.previous}?`,
              text: 'This also brings back your data from just before the update. Anything you added since then is saved as a backup, but the older version may not be able to open it.',
              yes: 'Go back',
              go: () => void updater.goBack(),
            })}>Go back to {version.previous}</button>
          )}
        </div>
      </Panel>

      <Panel className="wide" title="Backups" side="Kept on this laptop">
        <div className="backups">
          {backups.length === 0 && <p className="empty">No backups yet.</p>}
          {backups.map((b) => (
            <div className="row" key={b.name}>
              <span className="grow"><b>{when(b.taken)}</b><small>{REASONS[b.reason] ?? b.reason}, {size(b.bytes)}</small></span>
              <button className="link" onClick={() => setAsk({
                title: 'Restore this backup?',
                text: `${sync.view.on ? 'All your computers go back to how things were' : 'Your data goes back to how it was'} on ${when(b.taken)}. What you have now is backed up first, so you can undo this.`,
                yes: 'Restore',
                go: () => void attempt(async () => { await backend.restoreBackup(b.name); await store.load(); }, 'Your backup has been restored.'),
              })}>Restore</button>
            </div>
          ))}
        </div>
        <div className="panel-foot">
          <button className="primary" onClick={() => void attempt(backend.createBackup, 'Backup saved.')}>Back up now</button>
          <button className="quiet" onClick={() => void attempt(backend.openBackups, '')}>Show the files</button>
          <span aria-live="polite">{note}</span>
        </div>
      </Panel>

      <Panel title="Effects and gestures">
        <div className="module">
          <div className="grow"><b>Motion and glow</b><small>Switch off for a calmer screen</small></div>
          <Switch on={settings.effects()} label="Motion and glow" onChange={(on) => void settings.setEffects(on)} />
        </div>
        <div className="module">
          <div className="grow"><b>Swipe between tabs</b><small>Two fingers on the touchpad, one on your phone. Ctrl+Tab always works</small></div>
          <Switch on={settings.swipe()} label="Swipe between tabs" onChange={(on) => void settings.setSwipe(on)} />
        </div>
        <p className="muted small">{sync.view.on ? 'Life OS goes online to sync with your Google Drive and to look for updates.' : 'Everything you enter stays on this laptop. Life OS only goes online to look for updates.'}</p>
      </Panel>

      {ask && (
        <Dialog title={ask.title} onClose={() => setAsk(null)}>
          <p>{ask.text}</p>
          <div className="form-foot">
            <button className="primary" onClick={() => { ask.go(); setAsk(null); }}>{ask.yes}</button>
            <button className="quiet" onClick={() => setAsk(null)}>Cancel</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
