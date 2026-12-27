import { useState } from 'react';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Activity, blankForm, type Form } from './Activity';
import * as data from './data';
import { f1, nextWorkout, type Kind } from './logic';
import { Overview } from './Overview';
import { KINDS, Segments } from './parts';
import { Progress, type View } from './Progress';
import { Split } from './Split';
import { Workout, type Finished } from './Workout';
import './gym.css';

const TABS = [{ id: 'workout', name: 'Workout' }, { id: 'overview', name: 'Overview' }, { id: 'split', name: 'My split' }, { id: 'progress', name: 'Progress' }] as const;
type Tab = (typeof TABS)[number]['id'];

export function Screen() {
  useStore();
  const now = useToday();
  const [tab, setTab] = useState<Tab>('workout');
  const [kind, setKind] = useState<Kind>('weights');
  const [workout, setWorkout] = useState<string | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [forms, setForms] = useState<{ cardio?: Form; sport?: Form }>({});
  const [exercise, setExercise] = useState<string | null>(null);
  const [view, setView] = useState<View>('climb');

  /** A saved one has been dealt with, so coming back starts a new one. */
  const start = (k: Kind) => {
    if (k === 'weights') {
      setFinished(null);
      setWorkout(null);
    } else if (forms[k]?.saved) setForms({ ...forms, [k]: undefined });
    setKind(k);
    setTab('workout');
  };
  const pickTab = (t: Tab) => {
    if (t === 'workout' && tab !== 'workout') {
      setFinished(null);
      setForms({ cardio: forms.cardio?.saved ? undefined : forms.cardio, sport: forms.sport?.saved ? undefined : forms.sport });
    }
    setTab(t);
  };
  const see = (id: string) => {
    setExercise(id);
    setTab('progress');
  };
  const about = (k: Kind) => {
    if (k === 'weights') {
      const next = nextWorkout(data.split(), data.sessions(), now)?.workout.name ?? 'rest';
      const done = data.sessions().findLast((s) => s.day === now);
      return done ? `Saved today: ${done.name}` : `Next: ${next}`;
    }
    const last = data.lastOf(k);
    if (!last) return 'Nothing logged yet';
    return last.day === now ? `Saved today: ${last.name}` : `Last: ${last.name}, ${last.km ? `${f1(last.km)} km` : `${f1(last.minutes)} min`}`;
  };

  const kinds = (
    <div className="cards">
      {(Object.keys(KINDS) as Kind[]).map((k) => (
        <button key={k} className="card" aria-pressed={k === kind} onClick={() => setKind(k)}><i style={{ background: KINDS[k].colour }} /><span><b>{KINDS[k].name}</b><small>{about(k)}</small></span></button>
      ))}
    </div>
  );

  return (
    <div className="gym">
      <div><Segments label="Gym screens" options={TABS} value={tab} onPick={pickTab} /></div>
      {tab === 'workout' && (
        <div className="gym-cols">
          {kind === 'weights'
            ? <Workout kinds={kinds} picked={workout} onPick={setWorkout} finished={finished} onFinished={setFinished} see={see} />
            : <Activity key={kind} kinds={kinds} kind={kind} form={forms[kind] ?? blankForm(kind)} onForm={(f) => setForms({ ...forms, [kind]: f })} overview={() => pickTab('overview')} />}
        </div>
      )}
      {tab === 'overview' && <Overview start={start} see={see} />}
      {tab === 'split' && <div className="gym-cols"><Split /></div>}
      {tab === 'progress' && <div className="gym-cols"><Progress exercise={exercise} onExercise={setExercise} view={view} onView={setView} /></div>}
    </div>
  );
}
