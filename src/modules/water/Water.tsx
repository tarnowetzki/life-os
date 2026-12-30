import { useState, type FormEvent } from 'react';
import type { Day } from '../../core/dates';
import { settings } from '../../core/settings';
import { Dialog, num, Panel, Stepper } from '../../ui/parts';
import { habits } from '../discipline/data';
import { drink, drunk, goals, linked, saveTarget, undo } from './data';
import { goalOn, litres, SIZES } from './logic';
import './water.css';

/** The glass on the Today page. */
export function Water({ now }: { now: Day }) {
  const [form, setForm] = useState(false);
  const ml = drunk(now), goal = goalOn(goals(), now), habit = linked();
  const there = ml >= goal;
  return (
    <Panel className="water">
      <svg viewBox="0 0 80 100" aria-hidden="true">
        <defs><clipPath id="glass"><path d="M8 6H72L66 90Q65 95 60 95H20Q15 95 14 90Z" /></clipPath></defs>
        <g clipPath="url(#glass)">
          <g className="level" style={{ transform: `translateY(${96 - Math.min(1, ml / goal) * 80}px)` }}>
            <path className="wave back" d="M0 0Q20 -7 40 0T80 0T120 0T160 0T200 0V110H0Z" /><path className="wave" d="M0 3Q20 9 40 3T80 3T120 3T160 3T200 3V110H0Z" />
          </g>
          <path d="M18 8L23 90" stroke="#fff" strokeWidth="3" opacity=".25" />
        </g>
        <path d="M8 6L14 90Q15 95 20 95H60Q65 95 66 90L72 6" fill="none" stroke="#d5e3ff" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div className="grow">
        <div className="between"><h2>Water</h2><button className="link" onClick={() => setForm(true)}>Change</button></div>
        <div className="sum" role="status">{litres(ml)}</div>
        <small>{there ? `${litres(goal)} reached${habit ? `, "${habit.name}" is ticked` : ''}` : `of ${litres(goal)} today`}</small>
        <div className="water-buttons">
          {SIZES.map((n) => <button key={n} aria-label={`Add ${n} ml`} onClick={() => void drink(n, now)}>+{n}</button>)}
          <button className="link" disabled={!ml} onClick={() => void undo(now)}>Undo</button>
        </div>
      </div>
      {form && <Target now={now} close={() => setForm(false)} />}
    </Panel>
  );
}

function Target({ now, close }: { now: Day; close: () => void }) {
  const [text, setText] = useState(String(goalOn(goals(), now) / 1000));
  const list = habits().filter((h) => !h.end);
  const [habit, setHabit] = useState(linked()?.id ?? '');
  const ml = Math.round(num(text) * 1000);
  const ready = ml >= 250 && ml <= 10_000;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void saveTarget(ml, habit, now);
    close();
  };
  return (
    <Dialog title="Your water" onClose={close}>
      <form onSubmit={submit}>
        <div className="field"><b>Litres a day</b><Stepper label="Litres a day" value={text} step={0.25} onChange={setText} /></div>
        {!ready && <p className="muted">Pick 0.25 to 10 litres.</p>}
        {settings.moduleOn('discipline') && list.length > 0 && (
          <label>Tick a habit when you get there<select value={habit} onChange={(e) => setHabit(e.target.value)}><option value="">No habit</option>{list.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
        )}
        <div className="form-foot"><button className="primary" disabled={!ready}>Save</button><button type="button" className="quiet" onClick={close}>Cancel</button></div>
      </form>
    </Dialog>
  );
}
