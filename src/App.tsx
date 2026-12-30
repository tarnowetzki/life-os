import { useCallback, useEffect, useMemo, useState } from 'react';
import { settings } from './core/settings';
import { message, store, useStore } from './core/store';
import { startSteps } from './core/steps';
import { startSync, statusText, sync } from './core/sync';
import { useUpdate } from './core/useUpdate';
import { Goals } from './goals/Goals';
import { MODULES } from './modules';
import { focusOpen, startFocus, Timer } from './modules/deepwork/Timer';
import { timer } from './modules/deepwork/data';
import { Settings } from './screens/Settings';
import { StatusLight } from './screens/Sync';
import { Today, useDay } from './screens/Today';
import { Sky } from './ui/Sky';
import { Pages } from './ui/Pages';
import { useSwipe } from './ui/useSwipe';
import { Search } from './search/Search';
import { Screen as Todo } from './todo/Screen';

export function App() {
  useStore();
  const [page, setPage] = useState('today');
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const updater = useUpdate();
  const [searching, setSearching] = useState(false);
  const [said, setSaid] = useState('');
  const go = useCallback((to: string) => setPage(to), []);

  useEffect(() => {
    Promise.all([store.load(), startSync()]).then(() => { setReady(true); startSteps().catch((e) => store.fail(message(e))); }, (e) => setProblem(message(e)));
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      // Not on top of something half filled in.
      if (!document.querySelector('dialog[open]')) setSearching(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(t);
  }, [said]);

  const tabs = MODULES.filter((m) => m.built && settings.moduleOn(m.id));
  const order = ['today', 'todo', 'goals', ...tabs.map((m) => m.id)];
  useSwipe({ order, now: page.split('/')[0], go, say: setSaid, busy: !ready || focusOpen() });

  if (problem) {
    return (
      <main className="problem">
        <h1>Your data could not be opened</h1>
        <p>{problem}</p>
      </main>
    );
  }
  if (!ready) return null;

  const open = tabs.find((m) => m.id === page);
  const Screen = open?.built?.Screen;
  const tab = (id: string, name: string) => (
    <button key={id} className="tab" aria-current={page.split('/')[0] === id ? 'page' : undefined} onClick={() => setPage(id)}>{name}</button>
  );

  return (
    <div className={`app ${settings.effects() ? '' : 'calm'} ${focusOpen() ? 'deep' : ''}`}>
      <Sky moving={settings.effects()} bright={focusOpen()} />
      <nav aria-label="Sections">
        <span className="logo">Life OS</span>
        {tab('today', 'Today')}
        {tab('todo', 'To do')}
        {tab('goals', 'Goals')}
        {tabs.map((m) => tab(m.id, m.name))}
        <span className="grow" />
        <button className="find" onClick={() => setSearching(true)}>Search <kbd>Ctrl K</kbd></button>
        {!timer() && settings.moduleOn('deepwork') && <button className="primary nav-focus" onClick={() => void startFocus(50)}>Start focus</button>}
        {updater.state.step === 'available' && page !== 'settings' && (
          <button className="link" onClick={() => setPage('settings')}>Version {updater.state.info.version} is ready</button>
        )}
        {sync.view.on && (
          <button className="sync-tab" aria-label={statusText(sync.view)} title={statusText(sync.view)} onClick={() => setPage('settings')}><StatusLight /><span className="sync-word">{statusText(sync.view)}</span></button>
        )}
        {tab('settings', 'Settings')}
      </nav>
      {store.error && (
        <div className="alert" role="alert"><span className="grow">{store.error}</span><button className="link" onClick={() => store.fail(null)}>Close</button></div>
      )}
      <Pages id={page} order={[...order, 'settings']}>
        {Screen ? <><h1 className="hidden">{open.name}</h1><Screen /></> : page === 'todo' ? <><h1 className="hidden">To do</h1><Todo /></> : page.startsWith('goals') ? <><h1 className="hidden">Goals</h1><Goals adding={page === 'goals/new'} /></> : page === 'settings' ? <><h1 className="hidden">Settings</h1><Settings updater={updater} /></> : <Today go={go} first={page.split('/')[1] as 'plan' | 'block' | undefined} />}
      </Pages>
      <Timer say={setSaid} />
      {searching && <Finder tabs={tabs} go={go} close={() => setSearching(false)} say={setSaid} />}
      {said && <div className="said" role="status">{said}</div>}
    </div>
  );
}

function Finder({ tabs, ...rest }: { tabs: typeof MODULES; go: (page: string) => void; close: () => void; say: (text: string) => void }) {
  const { now, items } = useDay();
  const pages = useMemo(() => [{ id: 'today', name: 'Today' }, { id: 'todo', name: 'To do' }, { id: 'goals', name: 'Goals' }, ...tabs, { id: 'settings', name: 'Settings' }].map(({ id, name }) => ({ id, name })), [tabs.length]);
  return <Search pages={pages} items={items} now={now} {...rest} />;
}
