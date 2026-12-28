import { useEffect, useState } from 'react';
import { settings } from './core/settings';
import { message, store, useStore } from './core/store';
import { startSteps } from './core/steps';
import { startSync, statusText, sync } from './core/sync';
import { useUpdate } from './core/useUpdate';
import { MODULES } from './modules';
import { Settings } from './screens/Settings';
import { StatusLight } from './screens/Sync';
import { Today } from './screens/Today';
import { Screen as Todo } from './todo/Screen';

export function App() {
  useStore();
  const [page, setPage] = useState('today');
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const updater = useUpdate();

  useEffect(() => {
    Promise.all([store.load(), startSync()]).then(() => { setReady(true); startSteps().catch((e) => store.fail(message(e))); }, (e) => setProblem(message(e)));
  }, []);

  if (problem) {
    return (
      <main className="problem">
        <h1>Your data could not be opened</h1>
        <p>{problem}</p>
      </main>
    );
  }
  if (!ready) return null;

  const tabs = MODULES.filter((m) => m.built && settings.moduleOn(m.id));
  const open = tabs.find((m) => m.id === page);
  const Screen = open?.built?.Screen;
  const tab = (id: string, name: string) => (
    <button key={id} className="tab" aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>{name}</button>
  );

  return (
    <div className={`app ${settings.effects() ? '' : 'calm'}`}>
      <nav aria-label="Sections">
        <span className="logo">Life OS</span>
        {tab('today', 'Today')}
        {tab('todo', 'To do')}
        {tabs.map((m) => tab(m.id, m.name))}
        <span className="grow" />
        {updater.state.step === 'available' && page !== 'settings' && (
          <button className="link" onClick={() => setPage('settings')}>Version {updater.state.info.version} is ready</button>
        )}
        {sync.view.on && (
          <button className="sync-tab" onClick={() => setPage('settings')}><StatusLight />{statusText(sync.view)}</button>
        )}
        {tab('settings', 'Settings')}
      </nav>
      {store.error && (
        <div className="alert" role="alert"><span className="grow">{store.error}</span><button className="link" onClick={() => store.fail(null)}>Close</button></div>
      )}
      <main key={page}>
        {Screen ? <><h1 className="hidden">{open.name}</h1><Screen /></> : page === 'todo' ? <><h1 className="hidden">To do</h1><Todo /></> : page === 'settings' ? <><h1 className="hidden">Settings</h1><Settings updater={updater} /></> : <Today go={setPage} />}
      </main>
    </div>
  );
}
