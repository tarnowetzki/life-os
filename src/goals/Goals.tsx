import { useState, type FormEvent } from 'react';
import { shortDay, today, type Day } from '../core/dates';
import { GROUP_COLOUR } from '../core/modules';
import { newId, useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { settings } from '../core/settings';
import { MODULES } from '../modules';
import { cents, typed } from '../modules/money/logic';
import { Dialog, num, Panel, Remove, Segments, Tick } from '../ui/parts';
import { current, goals, lifts, removeGoal, saveGoal, SOURCES, toggleGoal, toggleMilestone, valueText } from './data';
import { open, part, reached, timeLeft, type Goal, type Source } from './logic';
import './goals.css';

const areaOf = (g: Goal) => MODULES.find((m) => m.id === (g.link ? SOURCES.find((s) => s.id === g.link!.to)!.module : g.area));
const by = (d: Day) => `${shortDay(d)} ${d.slice(0, 4)}`;
export { areaOf };

export function Goals({ adding = false }: { adding?: boolean }) {
  useStore();
  const now = useToday();
  const [form, setForm] = useState<Goal | 'new' | null>(adding ? 'new' : null);
  const all = goals(), going = open(all), got = reached(all);
  return (
    <div className="goals">
      <div className="between">
        <h2 className="page-title">{going.length ? `${going.length} ${going.length === 1 ? 'goal' : 'goals'} to reach` : got.length ? 'Every goal reached' : 'What do you want to reach?'}</h2>
        <button className="primary" onClick={() => setForm('new')}>New goal</button>
      </div>
      {!all.length && <Panel><p className="empty">Give a goal a name and a few steps on the way. Tick them off yourself, or let a goal follow your money, weight, lifts or books, and its steps tick themselves.</p></Panel>}
      <div className="goal-grid">{going.map((g) => <Card key={g.id} g={g} now={now} edit={() => setForm(g)} />)}</div>
      {got.length > 0 && <><h2>Reached</h2><div className="goal-grid">{got.map((g) => <Card key={g.id} g={g} now={now} edit={() => setForm(g)} />)}</div></>}
      {form && <GoalForm key={form === 'new' ? 'new' : form.id} goal={form === 'new' ? undefined : form} close={() => setForm(null)} />}
    </div>
  );
}

function Card({ g, now, edit }: { g: Goal; now: Day; edit: () => void }) {
  const p = Math.round(part(g) * 100), area = areaOf(g), is = g.link && !g.done ? current(g.link) : null;
  const all = !g.link && !g.done && g.milestones.length > 0 && g.milestones.every((m) => m.done);
  const facts = [g.done ? `Reached ${by(g.done)}` : g.by ? `By ${by(g.by)}` : 'No date', timeLeft(g, now), g.link ? `follows ${area?.name}` : area?.name].filter(Boolean);
  return (
    <Panel className={`goal-card ${g.done ? 'got' : ''}`}>
      <svg viewBox="0 0 120 120" role="img" aria-label={`${p} percent`}>
        <circle cx="60" cy="60" r="50" /><circle cx="60" cy="60" r="50" pathLength={100} transform="rotate(-90 60 60)" strokeDasharray={`${p} 100`} opacity={p ? 1 : 0} />
        {g.done ? <path d="M60 34L68 52L86 60L68 68L60 86L52 68L34 60L52 52Z" /> : <text x="60" y="70">{p}%</text>}
      </svg>
      <div className="goal-main">
        <div className="between"><h2>{g.name}</h2><button className="link" aria-label={`Change ${g.name}`} onClick={edit}>Change</button></div>
        <small>{area && <i style={{ background: GROUP_COLOUR[area.group] }} />}{facts.join(', ')}</small>
        {g.link && is !== null && <small>Now {valueText(g.link, is)} of {valueText(g.link, g.link.target)}</small>}
        {g.milestones.map((m) => g.link
          ? <div className="item still" key={m.id}><Tick on={!!m.done} colour="#ffc06a" /><span className="grow"><b>{m.name}</b>{m.done && <small>{by(m.done)}</small>}</span></div>
          : <button className="item" key={m.id} aria-pressed={!!m.done} disabled={!!g.done} onClick={() => void toggleMilestone(g, m.id)}><Tick on={!!m.done} colour="#ffc06a" /><span className="grow"><b>{m.name}</b>{m.done && <small>{by(m.done)}</small>}</span></button>)}
        {!g.link && (g.done ? <button className="link start" onClick={() => void toggleGoal(g)}>Not reached after all</button>
          : (all || !g.milestones.length) && <button className="primary" onClick={() => void toggleGoal(g)}>I reached this goal</button>)}
      </div>
    </Panel>
  );
}

const UNIT = { invested: 'euro', weight: 'kg', lift: 'kg', books: 'books' };
const steps = (list: Goal['milestones']) => (list.length ? list : [{ id: newId(), name: '' }]);

function GoalForm({ goal: g, close }: { goal?: Goal; close: () => void }) {
  const sources = SOURCES.filter((s) => settings.moduleOn(s.module) || s.id === g?.link?.to);
  const areas = MODULES.filter((m) => settings.moduleOn(m.id));
  const [name, setName] = useState(g?.name ?? '');
  const [date, setDate] = useState(g?.by ?? '');
  const [to, setTo] = useState<Source | 'self'>(g?.link?.to ?? 'self');
  const [area, setArea] = useState(g?.area ?? '');
  const [list, setList] = useState(steps(g?.link ? [] : g?.milestones ?? []));
  const [target, setTarget] = useState(g?.link ? (g.link.to === 'invested' ? typed(g.link.target) : String(g.link.target)) : '');
  const [had, setHad] = useState(g?.link?.to === 'invested' && g.link.start ? typed(g.link.start) : '');
  const [exercise, setExercise] = useState(g?.link?.exercise ?? lifts()[0]?.id ?? '');
  const [sure, setSure] = useState(false);

  const read = (t: string) => (to === 'invested' ? cents(t) ?? 0 : to === 'books' ? Math.round(num(t)) : num(t));
  const kept = g?.link && g.link.to === to && g.link.exercise === (to === 'lift' ? exercise : undefined) ? g.link : null;
  const day = kept?.day ?? today();
  const base = to === 'self' ? null : to === 'invested' ? read(had) : to === 'books' ? 0 : kept?.start ?? current({ to, day, start: 0, exercise });
  const start = base ?? (to === 'lift' ? 0 : null);
  const value = read(target);
  const problem = to === 'self' || !target ? '' : start === null ? 'Add your weight in Body stats first.' : value === start || (to !== 'weight' && value < start) ? (to === 'weight' ? 'That is what you weigh now.' : `You are already at ${valueText({ to }, start)}.`) : '';
  const ready = name.trim() !== '' && (to === 'self' || (value > 0 && start !== null && !problem));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const kept = { id: g?.id, at: g?.at, name, by: date || undefined };
    saveGoal(to === 'self'
      ? { ...kept, area: area || undefined, milestones: list, done: g?.link ? undefined : g?.done }
      : { ...kept, milestones: [], link: { to, day, start: start!, target: value, exercise: to === 'lift' ? exercise : undefined } });
    close();
  };
  const put = (i: number, name: string) => setList(list.map((m, k) => (k === i ? { ...m, name } : m)));
  return (
    <Dialog title={g ? 'Change goal' : 'New goal'} onClose={close}>
      <form onSubmit={submit}>
        <label>What do you want to reach?<input autoFocus maxLength={60} value={name} placeholder="For example, run a half marathon" onChange={(e) => setName(e.target.value)} /></label>
        <label><span>By when <span className="muted">(if you like)</span></span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <fieldset><legend>How do you tick off steps?</legend>
          <Segments label="How steps are ticked off" options={[{ id: 'self' as const, name: 'Myself' }, ...sources]} value={to} onPick={(t) => { setTo(t); setTarget(''); }} />
        </fieldset>
        {to === 'self' ? (
          <>
            <fieldset><legend>Steps on the way</legend>
              {list.map((m, i) => (
                <div className="row" key={m.id}>
                  <input className="grow" aria-label={`Step ${i + 1}`} maxLength={80} value={m.name} onChange={(e) => put(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && m.name.trim()) { e.preventDefault(); const box = e.currentTarget.closest('fieldset')!; if (i === list.length - 1) setList([...list, { id: newId(), name: '' }]); setTimeout(() => box.querySelectorAll('input')[i + 1]?.focus(), 40); } }} />
                  <button type="button" className="round" aria-label={`Remove step ${i + 1}`} disabled={list.length === 1} onClick={() => setList(list.filter((x) => x !== m))}>×</button>
                </div>
              ))}
              <button type="button" className="link start" onClick={() => setList([...list, { id: newId(), name: '' }])}>Add a step</button>
            </fieldset>
            <label>Part of your life<select value={area} onChange={(e) => setArea(e.target.value)}><option value="">None in particular</option>{areas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          </>
        ) : (
          <>
            {to === 'lift' && <label>Exercise<select value={exercise} onChange={(e) => setExercise(e.target.value)}>{lifts().map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
            <label>{to === 'books' ? 'How many books, from now on' : `Target, ${UNIT[to]}`}<input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.slice(0, 12))} /></label>
            {to === 'invested' && <label><span>Already put aside, euro <span className="muted">(if you like)</span></span><input inputMode="decimal" value={had} onChange={(e) => setHad(e.target.value.slice(0, 12))} /></label>}
            <p className={problem ? 'warm' : 'muted small'}>{problem || 'It gets 4 steps, one for each quarter of the way. They tick themselves from what you enter.'}</p>
          </>
        )}
        <div className="form-foot">
          <button className="primary" disabled={!ready}>{g ? 'Save' : 'Add goal'}</button>
          <button type="button" className="quiet" onClick={close}>Cancel</button>
          {g && <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeGoal(g.id); close(); }} text="its steps" />}
        </div>
      </form>
    </Dialog>
  );
}
