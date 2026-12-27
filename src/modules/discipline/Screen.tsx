import { useState, type FormEvent } from 'react';
import { addDays, longDay, shortDay, today, WEEKDAYS, weekStart, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { ConsistencyChart, ProgressChart } from '../../ui/charts';
import { Dialog, Panel, Tick } from '../../ui/parts';
import * as data from './data';
import { dayState, listFor, noteFor, percent, quitStats, scheduleOn, score, total, type Habit, type Quit, type Schedule } from './logic';

const TONES = { all: 'full', some: 'part', none: 'missed', rest: 'rest', open: 'open', out: 'out' };
const LEGEND = [
  { tone: 'full', name: 'All done' },
  { tone: 'part', name: 'Some' },
  { tone: 'missed', name: 'Missed' },
  { tone: 'rest', name: 'Nothing due' },
];

type Open = { kind: 'habit'; habit?: Habit } | { kind: 'quit'; quit?: Quit } | { kind: 'slip'; quit: Quit } | null;

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<Day | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const day = picked ?? now;
  const habits = data.habits();
  const done = data.done();
  const quits = data.quits();
  const slips = data.slips();
  const list = listFor(habits, done, day);
  const archived = habits.filter((h) => h.end);
  const recent = percent(total(habits, done, addDays(now, -29), now, now));
  const ever = percent(total(habits, done, habits.reduce((m, h) => (h.start < m ? h.start : m), now), now, now));
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(weekStart(now), -7 * (11 - i)));
  const close = () => setOpen(null);

  return (
    <div className="columns">
      <Panel
        className="wide"
        title={day === now ? 'Today' : longDay(day)}
        side={
          <div className="row">
            <button className="round" aria-label="Day before" onClick={() => setPicked(addDays(day, -1))}>‹</button>
            <button className="round" aria-label="Day after" disabled={day >= now} onClick={() => setPicked(addDays(day, 1) >= now ? null : addDays(day, 1))}>›</button>
            {day !== now && <button className="link" onClick={() => setPicked(null)}>Back to today</button>}
          </div>
        }
      >
        {list.length === 0 && (
          <p className="empty">{habits.some((h) => !h.end) ? 'Nothing is due on this day.' : 'Add the first thing you want to do regularly, such as waking up on time or drinking enough water.'}</p>
        )}
        {list.map((h) => {
          const on = !!done.get(h.id)?.has(day);
          const p = percent(score(h, done.get(h.id), addDays(now, -29), now, now));
          return (
            <div className="habit" key={h.id}>
              <button className="item" aria-pressed={on} onClick={() => void data.setCheck(h.id, day, !on)}>
                <Tick on={on} colour="#b3adff" />
                <span className="grow"><b>{h.name}</b><small>{noteFor(h, done, day)}</small></span>
                <span className="figure">{p === null ? 'New' : `${p}%`}</span>
              </button>
              <button className="link" aria-label={`Edit ${h.name}`} onClick={() => setOpen({ kind: 'habit', habit: h })}>Edit</button>
            </div>
          );
        })}
        <div className="panel-foot">
          <button className="primary" onClick={() => setOpen({ kind: 'habit' })}>Add a habit</button>
        </div>
      </Panel>

      <Panel title="Things to quit">
        {quits.length === 0 && <p className="empty">Track the days since you last did something you want to stop.</p>}
        {quits.map((q) => {
          const s = quitStats(q, slips, now);
          return (
            <div className="quit" key={q.id}>
              <div className="big">{s.days}</div>
              <div className="grow"><b>{q.name}</b><small>{s.days === 1 ? 'day' : 'days'} free, longest {s.longest}</small></div>
              <button className="quiet" onClick={() => setOpen({ kind: 'slip', quit: q })}>I slipped</button>
              <button className="link" aria-label={`Edit ${q.name}`} onClick={() => setOpen({ kind: 'quit', quit: q })}>Edit</button>
            </div>
          );
        })}
        <div className="panel-foot"><button className="quiet" onClick={() => setOpen({ kind: 'quit' })}>Add something to quit</button></div>
      </Panel>

      <Panel className="wide" title="Consistency, last 12 weeks" side="Click a day to fill it in">
        <ConsistencyChart
          now={now}
          picked={day}
          onPick={(d) => setPicked(d === now ? null : d)}
          legend={LEGEND}
          cell={(d) => {
            const s = dayState(habits, done, d, now);
            const text = s.state === 'out' ? (d > now ? 'still to come' : 'before you started') : s.state === 'rest' ? 'nothing due' : `${s.done} of ${s.wanted} done`;
            return { tone: TONES[s.state], text, off: d > now };
          }}
        />
      </Panel>

      <Panel title="Progression" side={ever === null ? undefined : `${recent ?? 0}% in 30 days, ${ever}% overall`}>
        <ProgressChart points={weeks.map((week) => ({ week, value: percent(total(habits, done, week, addDays(week, 6), now)) }))} />
        <p className="muted small">One missed day a week never breaks a streak. A second one does, but your overall percentage always stays.</p>
      </Panel>

      {archived.length > 0 && (
        <Panel title="Paused habits">
          {archived.map((h) => (
            <div className="quit" key={h.id}>
              <div className="grow"><b>{h.name}</b><small>Paused on {shortDay(h.end!)}</small></div>
              <button className="quiet" onClick={() => void data.bringBack(h)}>Start again</button>
              <button className="link" onClick={() => setOpen({ kind: 'habit', habit: h })}>Edit</button>
            </div>
          ))}
        </Panel>
      )}

      {open?.kind === 'habit' && <HabitForm habit={open.habit} onClose={close} />}
      {open?.kind === 'quit' && <QuitForm quit={open.quit} onClose={close} />}
      {open?.kind === 'slip' && <SlipForm quit={open.quit} onClose={close} />}
    </div>
  );
}

function HabitForm({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const was = habit && scheduleOn(habit, today());
  const [name, setName] = useState(habit?.name ?? '');
  const [type, setType] = useState<Schedule['type']>(was?.type ?? 'daily');
  const [days, setDays] = useState<number[]>(was?.type === 'days' ? was.days : [1, 2, 3, 4, 5]);
  const [times, setTimes] = useState(was?.type === 'weekly' ? was.times : 3);
  const [sure, setSure] = useState(false);
  const ready = name.trim() !== '' && (type !== 'days' || days.length > 0);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const schedule: Schedule = type === 'daily' ? { type } : type === 'days' ? { type, days: [...days].sort() } : { type, times };
    void (habit ? data.editHabit(habit, name.trim(), schedule) : data.addHabit(name.trim(), schedule));
    onClose();
  };
  return (
    <Dialog title={habit ? 'Edit habit' : 'Add a habit'} onClose={onClose}>
      <form onSubmit={submit}>
        <label>What do you want to do?<input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Read before bed" /></label>
        <fieldset>
          <legend>How often?</legend>
          <div className="choices">
            {([['daily', 'Every day'], ['days', 'Certain days'], ['weekly', 'Times a week']] as const).map(([t, label]) => (
              <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>{label}</button>
            ))}
          </div>
          {type === 'days' && (
            <div className="choices">
              {WEEKDAYS.map((d, i) => (
                <button type="button" key={d} aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1])}>{d}</button>
              ))}
            </div>
          )}
          {type === 'weekly' && (
            <div className="choices">
              {[1, 2, 3, 4, 5, 6].map((n) => <button type="button" key={n} aria-pressed={times === n} onClick={() => setTimes(n)}>{n}</button>)}
            </div>
          )}
        </fieldset>
        {habit && <p className="muted small">A new schedule counts from today. Earlier days keep the old one.</p>}
        <div className="form-foot">
          <button className="primary" disabled={!ready}>Save</button>
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          {habit && !habit.end && <button type="button" className="quiet" onClick={() => { void data.archiveHabit(habit); onClose(); }}>Pause</button>}
          {habit && <Remove sure={sure} ask={() => setSure(true)} text="its history" go={() => { void data.deleteHabit(habit); onClose(); }} />}
        </div>
      </form>
    </Dialog>
  );
}

function QuitForm({ quit, onClose }: { quit?: Quit; onClose: () => void }) {
  const [name, setName] = useState(quit?.name ?? '');
  const [start, setStart] = useState(quit?.start ?? today());
  const [sure, setSure] = useState(false);
  const slips = quit ? data.slips().filter((s) => s.quit === quit.id).sort((a, b) => (a.day < b.day ? 1 : -1)) : [];
  const ready = name.trim() !== '' && start !== '' && start <= today();
  return (
    <Dialog title={quit ? 'Edit' : 'Add something to quit'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!ready) return; void (quit ? data.editQuit(quit, name.trim(), start) : data.addQuit(name.trim(), start)); onClose(); }}>
        <label>What do you want to quit?<input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Snoozing the alarm" /></label>
        <label>Free of it since<input type="date" max={today()} value={start} onChange={(e) => setStart(e.target.value)} /></label>
        {slips.length > 0 && (
          <div className="slips">
            <span>Slips</span>
            {slips.map((s) => (
              <div key={s.id} className="row"><span className="grow">{shortDay(s.day)}{s.trigger ? `: ${s.trigger}` : ''}</span>
                <button type="button" className="link" onClick={() => void data.deleteSlip(s.id)}>Remove</button></div>
            ))}
          </div>
        )}
        <div className="form-foot">
          <button className="primary" disabled={!ready}>Save</button>
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          {quit && <Remove sure={sure} ask={() => setSure(true)} text="its history" go={() => { void data.deleteQuit(quit); onClose(); }} />}
        </div>
      </form>
    </Dialog>
  );
}

function SlipForm({ quit, onClose }: { quit: Quit; onClose: () => void }) {
  const [day, setDay] = useState(today());
  const [trigger, setTrigger] = useState('');
  const ready = day >= quit.start && day <= today();
  return (
    <Dialog title={quit.name} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!ready) return; void data.addSlip(quit.id, day, trigger.trim()); onClose(); }}>
        <p>It happens. Your longest run stays on the record.</p>
        <label>When?<input type="date" min={quit.start} max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label>What set it off? You can leave this empty.<input autoFocus maxLength={200} value={trigger} onChange={(e) => setTrigger(e.target.value)} /></label>
        <div className="form-foot"><button className="primary" disabled={!ready}>Save</button><button type="button" className="quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

const Remove = ({ sure, ask, go, text }: { sure: boolean; ask: () => void; go: () => void; text: string }) =>
  sure
    ? <button type="button" className="danger" onClick={go}>Delete it and {text}</button>
    : <button type="button" className="quiet" onClick={ask}>Delete</button>;
