import { useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { Activity, blankForm, type Form } from '../modules/gym/Activity';
import type { Kind } from '../modules/gym/logic';
import { KINDS, Segments } from '../modules/gym/parts';
import { about } from '../modules/gym/Screen';
import { WeightGoal } from '../goals/WeightGoal';
import { Workout, type Finished } from '../modules/gym/Workout';

const OPTIONS = (Object.keys(KINDS) as Kind[]).map((id) => ({ id, name: KINDS[id].name }));

/** Logging a workout. Looking back and changing the split happens on the laptop. */
export function Gym({ light }: { light: ReactNode }) {
  useStore();
  const now = useToday();
  const [kind, setKind] = useState<Kind>('weights');
  const [workout, setWorkout] = useState<string | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [forms, setForms] = useState<{ cardio?: Form; sport?: Form }>({});
  const top = (
    <>
      <header className="top"><div><small>{about(kind, now)}</small><h1>Gym</h1></div>{light}</header>
      <div><Segments label="What did you do" options={OPTIONS} value={kind} onPick={setKind} /></div>
    </>
  );
  return (
    <div className="gym">
      {kind === 'weights'
        ? <Workout kinds={top} picked={workout} onPick={setWorkout} finished={finished} onFinished={setFinished} />
        : <Activity key={kind} kinds={top} kind={kind} form={forms[kind] ?? blankForm(kind)} onForm={(f) => setForms({ ...forms, [kind]: f })} />}
      <WeightGoal now={now} />
    </div>
  );
}
