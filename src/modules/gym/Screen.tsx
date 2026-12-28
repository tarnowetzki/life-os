import { useState } from 'react';
import type { Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Activity, blankForm, formOf, type Form } from './Activity';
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

  /** The day picked in the calendar, and what is being changed on it. */
  const [day, setDay] = useState<Day | null>(null);
  const [edit, setEdit] = useState<data.Edit | null>(null);
  const change = (e: data.Edit) => {
    setEdit(e);
    window.scrollTo(0, 0);
  };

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
    setEdit(null);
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
  const kinds = <Kinds value={kind} onPick={setKind} about={(k) => about(k, now)} />;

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
      {tab === 'overview' && (edit ? <Past edit={edit} see={see} onDone={() => setEdit(null)} /> : <Overview start={start} see={see} day={day} onDay={setDay} change={change} />)}
      {tab === 'split' && <div className="gym-cols"><Split /></div>}
      {tab === 'progress' && <div className="gym-cols"><Progress exercise={exercise} onExercise={setExercise} view={view} onView={setView} /></div>}
    </div>
  );
}

/** The last thing done of each kind, or what comes next. */
export function about(k: Kind, now: Day) {
  if (k === 'weights') {
    const next = nextWorkout(data.split(), data.sessions(), now)?.workout.name ?? 'rest';
    const done = data.sessions().findLast((s) => s.day === now);
    return done ? `Saved today: ${done.name}` : `Next: ${next}`;
  }
  const last = data.lastOf(k);
  if (!last) return 'Nothing logged yet';
  return last.day === now ? `Saved today: ${last.name}` : `Last: ${last.name}, ${last.km ? `${f1(last.km)} km` : `${f1(last.minutes)} min`}`;
}

export const Kinds = ({ value, onPick, about }: { value: Kind; onPick: (k: Kind) => void; about: (k: Kind) => string }) => (
  <div className="cards">
    {(Object.keys(KINDS) as Kind[]).map((k) => (
      <button key={k} className="card" aria-pressed={k === value} onClick={() => onPick(k)}><i style={{ background: KINDS[k].colour }} /><span><b>{KINDS[k].name}</b><small>{about(k)}</small></span></button>
    ))}
  </div>
);

/** The same screens as for today, for something logged before or a day that was missed. */
function Past({ edit, see, onDone }: { edit: data.Edit; see: (exercise: string) => void; onDone: () => void }) {
  const { day, session, activity } = edit;
  const [kind, setKind] = useState<Kind>(activity?.kind ?? 'weights');
  const [workout, setWorkout] = useState<string | null>(null);
  const [forms, setForms] = useState<{ cardio?: Form; sport?: Form }>(activity ? { [activity.kind]: formOf(activity.name, activity) } : {});
  const adding = { weights: 'A workout you forgot', cardio: 'A run, ride or swim', sport: 'A match or a game' };
  const kinds = session || activity ? null : <Kinds value={kind} onPick={setKind} about={(k) => adding[k]} />;
  return (
    <div className="gym-cols">
      {kind === 'weights'
        ? <Workout kinds={kinds} picked={workout} onPick={setWorkout} finished={null} onFinished={() => {}} see={see} past={edit} onDone={onDone} />
        : <Activity key={kind} kinds={kinds} kind={kind} form={forms[kind] ?? blankForm(kind, day)} onForm={(f) => setForms({ ...forms, [kind]: f })} overview={onDone} past={edit} />}
    </div>
  );
}
