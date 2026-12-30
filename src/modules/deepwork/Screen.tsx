import { useState, type FormEvent } from 'react';
import { weekStart, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { num, Panel, Remove, Segments, Stepper } from '../../ui/parts';
import { focuses, removeFocus, saveTarget, targets, timer } from './data';
import { distractedPerHour, ENOUGH_DAYS, hours, labels, LENGTHS, perDay, targetOn, XP } from './logic';
import { startFocus } from './Timer';
import './deepwork.css';

const time = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const long = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

export function Screen() {
  useStore();
  const now = useToday();
  return (
    <div className="columns deep-page">
      <Hero now={now} />
      <div className="stack"><Sessions now={now} /><BestHours now={now} /><Distractions now={now} /></div>
    </div>
  );
}

function Hero({ now }: { now: Day }) {
  const [label, setLabel] = useState('');
  const [length, setLength] = useState(50);
  const [target, setTarget] = useState<string | null>(null);
  const all = focuses(), done = perDay(all).get(now) ?? 0, goal = targetOn(targets(), now), used = labels(all).slice(0, 5);
  const submit = (e: FormEvent) => { e.preventDefault(); void startFocus(length, label); };
  return (
    <Panel className="hero wide">
      <svg viewBox="0 0 240 240" role="img" aria-label={`${long(done)} of ${long(goal)} focused today`}>
        <circle cx="120" cy="120" r="104" /><circle cx="120" cy="120" r="104" pathLength={100} transform="rotate(-90 120 120)" strokeDasharray={`${Math.min(100, (done / goal) * 100)} 100`} opacity={done ? 1 : 0} />
        <text x="120" y="132">{done}</text><text x="120" y="160" className="sub">of {goal} min</text>
      </svg>
      <div className="hero-side">
        <form onSubmit={submit}>
          <h2 className="page-title">Deep work</h2>
          <label>What will you work on?<input value={label} maxLength={40} placeholder="For example, study" onChange={(e) => setLabel(e.target.value)} /></label>
          {used.length > 0 && <div className="choices">{used.map((l) => <button type="button" key={l} aria-pressed={l === label} onClick={() => setLabel(l)}>{l}</button>)}</div>}
          <Segments label="Length" options={LENGTHS.map((n) => ({ id: n, name: `${n} min` }))} value={length} onPick={setLength} />
          <button className="primary big-start" disabled={!!timer()}>{timer() ? 'A focus is running' : 'Start focus'}</button>
        </form>
        {target === null
          ? <p className="muted small">{done >= goal ? `Target reached, +${XP} XP.` : `${long(goal - done)} to go for +${XP} XP today.`} <button className="link" onClick={() => setTarget(String(goal))}>Change target</button></p>
          : (
            <form className="field-line" onSubmit={(e) => { e.preventDefault(); const m = Math.round(num(target)); if (m >= 5) { void saveTarget(m, now); setTarget(null); } }}>
              <Stepper label="Minutes a day" value={target} step={5} whole onChange={setTarget} /><button className="primary" disabled={num(target) < 5}>Save</button><button type="button" className="link" onClick={() => setTarget(null)}>Cancel</button>
            </form>
          )}
      </div>
    </Panel>
  );
}

function Sessions({ now }: { now: Day }) {
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const list = focuses().filter((f) => f.day === now).sort((a, b) => b.start - a.start);
  return (
    <Panel title="Today">
      {!list.length && <p className="muted">No focus yet today.</p>}
      {list.map((f) => (
        <div key={f.id}>
          <button className="focus-row" aria-expanded={open === f.id} onClick={() => { setOpen(open === f.id ? null : f.id); setSure(false); }}>
            <span className="grow"><b>{f.label || 'Focus'}</b><small>{time(f.start)}{f.distractions.length ? `, distracted ${f.distractions.length === 1 ? 'once' : `${f.distractions.length} times`}` : ''}</small></span><b>{long(f.minutes)}</b>
          </button>
          {open === f.id && <Remove sure={sure} ask={() => setSure(true)} go={() => void removeFocus(f.id)} text="its minutes" />}
        </div>
      ))}
    </Panel>
  );
}

function BestHours({ now }: { now: Day }) {
  const all = focuses(), { each, best } = hours(all, now), days = new Set(all.map((f) => f.day)).size;
  const first = Math.min(6, ...each.flatMap((n, h) => (n ? [h] : []))), most = Math.max(1, ...each);
  const two = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return (
    <Panel title="Your best hours">
      {best === null ? <p className="muted">They show up after {ENOUGH_DAYS} days with a focus. {days ? `You have ${days}.` : ''}</p> : (
        <>
          <p>You focus most between <b>{two(best)} and {two(best + 2)}</b>.</p>
          <div className="hour-bars" role="img" aria-label={each.flatMap((n, h) => (n ? [`${two(h)}: ${n} min`] : [])).join(', ')}>
            {each.slice(first).map((n, i) => { const h = i + first; return <div key={h}><i className={h === best || h === best + 1 ? 'top' : ''} style={{ height: `${(n / most) * 100}%` }} /><span>{h % 3 ? '' : h}</span></div>; })}
          </div>
          <small>The last 4 weeks</small>
        </>
      )}
    </Panel>
  );
}

function Distractions({ now }: { now: Day }) {
  const week = focuses().filter((f) => f.day >= weekStart(now)), sums = new Map<string, number>();
  for (const d of week.flatMap((f) => f.distractions)) { const n = d.note || 'Not said'; sums.set(n, (sums.get(n) ?? 0) + 1); }
  const each = distractedPerHour(week);
  return (
    <Panel title="What distracted you this week">
      {!sums.size && <p className="muted">Nothing so far. While the timer runs, you can note what pulled you away.</p>}
      {[...sums].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, times]) => <div className="row" key={n}><span className="grow">{n}</span><b>{times}×</b></div>)}
      {sums.size > 0 && each !== null && <small>About {each} an hour of focus</small>}
    </Panel>
  );
}
