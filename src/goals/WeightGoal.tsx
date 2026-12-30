import { useEffect, useState } from 'react';
import { weights } from '../core/body';
import { longDay, type Day } from '../core/dates';
import { f1 } from '../modules/gym/logic';
import { trend } from '../modules/stats/logic';
import { Panel, Segments } from '../ui/parts';
import { removeWeightGoal, saveWeightGoal, weightGoal } from './data';
import { estimate, PACES, planned, tooFast } from './logic';
import './goals.css';

const date = (d: Day) => `${longDay(d)} ${d.slice(0, 4)}`;

/** A weight to aim for, and about when. `onGrow` gets how many kilos the body picture should change. */
export function WeightGoal({ now, onGrow }: { now: Day; onGrow?: (kg: number) => void }) {
  const saved = weightGoal(), all = weights(), last = all.at(-1);
  const is = last ? Math.round(trend(all, last.day) * 10) / 10 : 0;
  const [draft, setDraft] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const kg = draft ?? saved?.kg ?? Math.round(is * 2) / 2;
  const grow = last ? kg - is : 0;
  useEffect(() => { onGrow?.(grow); }, [grow]);
  if (!last) return <Panel title="Weight goal"><p className="muted">Add your weight in Body stats first. Then you can pick a goal here and see about when you'll get there.</p></Panel>;

  const start = saved && draft === null ? saved.start : is;
  const e = estimate(all, is, { start, kg }, now);
  const pace = chosen ?? saved?.pace ?? 0.25;
  const pick = e.state !== 'reached' && e.state !== 'on';
  const why = { unknown: 'There are not enough weighings yet to see where it is going.', still: 'Your weight stood still in the last 6 weeks.', away: 'Your weight went the other way in the last 6 weeks.', far: 'At the pace of the last 6 weeks this takes more than 2 years.' };
  const at = pick ? planned(is, kg, pace, now) : null;
  const same = !saved && Math.abs(kg - is) < 0.5;
  const changed = saved ? kg !== saved.kg || (pick && pace !== (saved.pace ?? 0.25)) : !same;
  const p = e.state === 'on' ? e.pace : pace;
  return (
    <Panel title="Weight goal" side={same ? undefined : <b className="bright">{f1(is)} to {f1(kg)} kg</b>}>
      <input type="range" className="slide" aria-label="Weight goal, kg" min={Math.max(30, Math.round(Math.min(is, saved?.kg ?? is)) - 15)} max={Math.round(Math.max(is, saved?.kg ?? is)) + 15} step={0.5} value={kg} onChange={(x) => setDraft(Number(x.target.value))} />
      {same ? <p className="muted">Slide to the weight you want to reach. You are at {f1(is)} kg now.</p>
        : e.state === 'reached' ? <p role="status"><b>You reached it.</b> Slide on to set a new one.</p>
        : e.state === 'on' ? <p>Around <b>{date(e.day)}</b>, at the {Math.round(Math.abs(e.pace) * 100) / 100} kg a week of your last 6 weeks.</p>
        : (
          <>
            <p>{why[e.state]} Pick a pace:</p>
            <Segments label="Kilos a week" options={PACES.map((n) => ({ id: n, name: `${n} kg` }))} value={pace} onPick={setChosen} />
            <p>{at ? <>Around <b>{date(at)}</b>. That uses the {pace} kg a week you picked, not your own weighings.</> : 'That takes more than 2 years.'}</p>
          </>
        )}
      {!same && e.state !== 'reached' && tooFast(p, is) && <p className="small warm">That is quick. More than 1% of your weight a week is hard to keep up.</p>}
      {onGrow && !same && <span className="muted small">The body shows it as a rough picture.</span>}
      {(changed || saved) && (
        <div className="row wrap">
          {changed && <button className="primary" onClick={() => { void saveWeightGoal({ start: saved && kg === saved.kg ? saved.start : is, kg, pace }); setDraft(null); setChosen(null); }}>Save goal</button>}
          {draft !== null && <button className="link" onClick={() => { setDraft(null); setChosen(null); }}>Cancel</button>}
          {saved && !changed && <button className="link start" onClick={() => void removeWeightGoal()}>Remove goal</button>}
        </div>
      )}
    </Panel>
  );
}
