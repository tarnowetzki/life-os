import { useEffect, useState } from 'react';
import { settings } from '../core/settings';
import { message, store, useStore } from '../core/store';
import { levelFor } from '../core/ranks';
import { today, when, type Day } from '../core/dates';
import { startSync, statusText, sync } from '../core/sync';
import { MODULES } from '../modules';
import { focusOpen, Timer } from '../modules/deepwork/Timer';
import { Screen as DeepWork } from '../modules/deepwork/Screen';
import { KNOWN } from '../modules/others';
import { StatusLight } from '../screens/Sync';
import { Dialog } from '../ui/parts';
import { Sky } from '../ui/Sky';
import { Pages } from '../ui/Pages';
import { useSwipe } from '../ui/useSwipe';
import { disconnect, openPhone, phone } from './backend';
import { Connect } from './Connect';
import { AddFood, Diet, type Adding } from './Diet';
import { Goals } from '../goals/Goals';
import { Gym } from './Gym';
import type { Logging } from '../modules/mood/day';
import type { Month } from '../modules/money/logic';
import type { Asked as Paying } from '../modules/money/parts';
import type { State } from '../modules/reading/logic';
import type { Asked as Book } from '../modules/reading/parts';
import { Amount, Money } from './Money';
import { BookPage, Reading } from './Reading';
import { CheckIn, Log, Mood, type Asked } from './Mood';
import { Night, Sleep } from './Sleep';
import { Today } from './Today';
import { Todo } from './Todo';

const NAMES = { today: 'Today', todo: 'To do', goals: 'Goals', diet: 'Diet', gym: 'Gym' };
type Tab = keyof typeof NAMES;
export type Page = 'today' | 'todo' | 'gym' | 'sleep' | 'diet' | 'mood' | 'money' | 'reading' | 'goals' | 'deepwork';

/** Two pages with the same entries would write over each other, so only one may be open. */
const alone = () => new Promise<boolean>((done) => {
  if (!navigator.locks) return done(true);
  void navigator.locks.request('lifeos', { ifAvailable: true }, (lock) => {
    done(!!lock);
    return lock ? new Promise(() => {}) : undefined;
  });
});

export function App() {
  useStore();
  const [page, setPage] = useState<Page>('today');
  const [night, setNight] = useState<Day | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [logging, setLogging] = useState<Logging | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [dietDay, setDietDay] = useState<Day | null>(null);
  const [moodDay, setMoodDay] = useState<Day | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null);
  const [moneyMonth, setMoneyMonth] = useState<Month | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [shelf, setShelf] = useState<State | null>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');
  const [info, setInfo] = useState(false);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(t);
  }, [said]);
  const [scan, setScan] = useState(false);

  useEffect(() => {
    void (async () => {
      if (!(await alone())) return setProblem('Life OS is already open in another tab. Close that one, then open this again.');
      await openPhone();
      await Promise.all([store.load(), startSync()]);
      setReady(true);
    })().catch((e) => setProblem(message(e)));
  }, []);

  const go = (to: Page, fill: Day | null = null) => {
    setPage(to);
    setNight(fill);
    setAdding(null);
    setAsked(null);
    setLogging(null);
    setDietDay(null);
    setMoodDay(null);
    setPaying(null);
    setMoneyMonth(null);
    setBook(null);
    setShelf(null);
    if (to === page) window.scrollTo(0, 0);
  };
  const tabs: Tab[] = ['today', 'todo', 'goals', ...(settings.moduleOn('diet') ? ['diet' as const] : []), ...(settings.moduleOn('gym') ? ['gym' as const] : [])];
  /** The other pages are opened from Today, so they count as Today. */
  const tab: Tab = tabs.find((t) => t === page) ?? 'today';
  // From one of those, a swipe goes back to Today, or on to the next tab.
  useSwipe({ order: tab === page ? tabs : ['today', page, ...tabs.slice(1)], now: page, go: (to) => go(to as Page), say: setSaid, busy: !ready || !!(night || asked || logging || adding || paying || book) || focusOpen() });

  if (problem) return <main className="connect"><h1>Life OS could not open</h1><p>{problem}</p></main>;
  if (!ready) return null;
  const v = sync.view;
  if (!v.on || scan) return <Connect gone={v.gone} back={v.on ? () => setScan(false) : undefined} done={() => setScan(false)} />;

  const gym = settings.moduleOn('gym'), sleep = settings.moduleOn('sleep'), diet = settings.moduleOn('diet'), mood = settings.moduleOn('mood'), money = settings.moduleOn('money'), reading = settings.moduleOn('reading');
  const level = (id: Page) => levelFor(MODULES.find((m) => m.id === id)!.built!.xp(today())).level;
  const food = (a: Adding | null) => {
    setAdding(a);
    window.scrollTo(0, 0);
  };
  const ask = (a: Asked | null) => {
    setAsked(a);
    window.scrollTo(0, 0);
  };
  const log = (l: Logging | null) => {
    setLogging(l);
    window.scrollTo(0, 0);
  };
  const pay = (a: Paying | null) => {
    setPaying(a);
    window.scrollTo(0, 0);
  };
  const read = (a: Book | null) => {
    setBook(a);
    window.scrollTo(0, 0);
  };
  const light = <button className="sync-tab" onClick={() => setInfo(true)}><StatusLight />{statusText(v)}</button>;
  return (
    <div className={`phone ${settings.effects() ? '' : 'calm'} ${focusOpen() ? 'deep' : ''}`}>
      <Sky moving={settings.effects()} bright={focusOpen()} />
      {store.error && <div className="alert" role="alert"><span className="grow">{store.error}</span><button className="link" onClick={() => store.fail(null)}>Close</button></div>}
      {(v.newer || store.hasNewer(KNOWN)) && <p className="notice small">Your laptop has a newer version. Close Life OS here and open it again to see everything.</p>}
      {v.clock !== null && <p className="notice small">The clock on this phone is wrong. Set it right, or older changes may count as newer ones.</p>}
      <Pages order={['today', 'sleep', 'mood', 'money', 'reading', 'deepwork', 'todo', 'goals', 'diet', 'gym']} id={night || adding || asked || logging || paying || book ? `${page} ${!!night} ${!!adding} ${!!asked} ${!!logging} ${JSON.stringify(paying ?? book)}` : page}>
        {night && sleep ? <Night first={night} close={() => go(page)} /> : logging && mood ? <Log logging={logging} close={() => log(null)} /> : asked && mood ? <CheckIn asked={asked} close={() => ask(null)} /> : paying && money ? <Amount asked={paying} open={pay} close={() => pay(null)} /> : book && reading ? <BookPage asked={book} open={read} close={() => read(null)} /> : page === 'deepwork' && settings.moduleOn('deepwork') ? <><header className="top"><h1>Deep work</h1>{light}</header><DeepWork /></> : page === 'goals' ? <><header className="top"><h1>Goals</h1>{light}</header><Goals /></> : page === 'todo' ? <Todo light={light} /> : page === 'diet' && diet ? (adding ? <AddFood adding={adding} close={() => food(null)} /> : <Diet light={light} day={dietDay} pick={setDietDay} open={food} />) : page === 'gym' && gym ? <Gym light={light} /> : page === 'sleep' && sleep ? <Sleep light={light} open={(day) => go('sleep', day)} level={level('sleep')} /> : page === 'mood' && mood ? <Mood light={light} open={ask} log={log} day={moodDay} pick={setMoodDay} level={level('mood')} /> : page === 'money' && money ? <Money light={light} open={pay} level={level('money')} month={moneyMonth} pick={setMoneyMonth} /> : page === 'reading' && reading ? <Reading light={light} open={read} level={level('reading')} shelf={shelf} pick={setShelf} /> : <Today light={light} go={go} fillNight={() => go('today', today())} ask={ask} log={log} />}
      </Pages>
      <Timer say={setSaid} />
      {said && <div className="said" role="status">{said}</div>}
      <nav className="tabs" aria-label="Sections">
        {tabs.map((id) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>{NAMES[id]}</button>
        ))}
      </nav>
      {info && <Info close={() => setInfo(false)} scan={() => { setInfo(false); setScan(true); }} />}
    </div>
  );
}

function Info({ close, scan }: { close: () => void; scan: () => void }) {
  const [sure, setSure] = useState(false);
  const v = sync.view;
  const waiting = v.waiting ? `${v.waiting} ${v.waiting === 1 ? 'change waits' : 'changes wait'} on this phone and will go out by ${v.waiting === 1 ? 'itself' : 'themselves'}.` : 'Everything on this phone is also in your Google Drive.';
  const text = {
    synced: waiting, syncing: waiting, offline: `No internet. Keep going as normal. ${waiting}`,
    signin: 'Google no longer accepts the code on this phone. Nothing is lost. Scan a new one from your laptop to go on.',
    full: 'Your Google Drive is full. Nothing is lost, but free up some space there to sync again.',
    problem: `Syncing did not work. Nothing is lost, and Life OS keeps trying. ${v.problem}`,
  }[v.status];
  return (
    <Dialog title={statusText(v)} onClose={close}>
      <p>{text}</p>
      <p className="muted small">{v.last ? `Last synced ${when(v.last)}. ` : ''}Version {__VERSION__}.</p>
      {sure ? (
        <>
          <p>{v.waiting ? `${v.waiting} ${v.waiting === 1 ? 'change has' : 'changes have'} not been synced and would be lost. ` : ''}This removes Life OS's entries and its key from this phone. Your laptop and Google Drive keep theirs.</p>
          <div className="form-foot"><button className="danger" onClick={() => { close(); disconnect().catch((e) => store.fail(message(e))); }}>Disconnect this phone</button><button className="quiet" onClick={() => setSure(false)}>Cancel</button></div>
        </>
      ) : (
        <div className="form-foot">
          {v.status === 'signin' ? <button className="primary" onClick={scan}>Scan a new code</button> : <button className="primary" disabled={v.status === 'syncing'} onClick={() => void phone.syncNow()}>Sync now</button>}
          <button className="quiet" onClick={close}>Close</button>
          <button className="link" onClick={() => setSure(true)}>Disconnect</button>
        </div>
      )}
    </Dialog>
  );
}
