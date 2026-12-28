import { useState, type FormEvent } from 'react';
import { addDays, shortDay, type Day } from '../../core/dates';
import { num, Remove, Segments, Stepper } from '../../ui/parts';
import { goals, nightOf, nights, removeNight, saveGoal, saveNight } from './data';
import { against, columns, fromNoon, goalOn, hours, isTime, later, LEEWAY, long, noonClock, QUALITY, slept, suggest, type Range } from './logic';
import './sleep.css';

export const nightName = (day: Day, now: Day) => (day === now ? 'Last night' : `Night of ${shortDay(addDays(day, -1))} to ${shortDay(day)}`);

export const Length = ({ minutes: m }: { minutes: number }) => (
  <div className="slept" aria-label={long(m)}>{Math.floor(m / 60)}<small>h</small> {m % 60}<small>min</small></div>
);

export function Time({ label, value, onChange }: { label: string; value: string; onChange: (t: string) => void }) {
  const by = (n: number) => isTime(value) && onChange(later(value, n));
  return (
    <div className="field">
      <small>{label}</small>
      <div className="num time">
        <button type="button" aria-label={`5 minutes earlier, ${label}`} onClick={() => by(-5)}>−</button>
        <input type="time" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.slice(0, 5))} />
        <button type="button" aria-label={`5 minutes later, ${label}`} onClick={() => by(5)}>+</button>
      </div>
    </div>
  );
}

/** Fills in or changes one night. Give it a new `key` for another night. */
export function NightForm({ day, now, pick, done }: { day: Day; now: Day; pick: (day: Day) => void; done?: () => void }) {
  const saved = nightOf(day);
  const [f, setF] = useState(() => ({ ...suggest(nights(), goals(), day), quality: 0, ...saved }));
  const [other, setOther] = useState(false);
  const [sure, setSure] = useState(false);
  const times = isTime(f.bed) && isTime(f.up);
  const m = times ? slept({ ...f, day }) : 0;
  const same = saved && saved.bed === f.bed && saved.up === f.up && saved.quality === f.quality;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!times || !f.quality) return;
    void saveNight({ ...f, day });
    done?.();
  };
  return (
    <form className="night" onSubmit={submit}>
      <div className="night-sum">
        {times ? <Length minutes={m} /> : <p className="muted">Fill in both times.</p>}
        {times && <span className="muted">{against(m, goalOn(goals(), day).minutes)}</span>}
      </div>
      <div className="times">
        <Time label="Went to bed" value={f.bed} onChange={(bed) => setF({ ...f, bed })} />
        <Time label="Woke up" value={f.up} onChange={(up) => setF({ ...f, up })} />
      </div>
      <div className="field">
        <small id="quality">How well did you sleep?</small>
        <div className="quality choices" role="group" aria-labelledby="quality">
          {QUALITY.map((name, i) => <button type="button" key={name} aria-pressed={f.quality === i + 1} onClick={() => setF({ ...f, quality: i + 1 })}>{name}</button>)}
        </div>
      </div>
      <button className="primary save" disabled={!times || !f.quality || same}>{same ? 'Saved' : 'Save'}</button>
      <div className="night-foot">
        {other ? (
          <label className="grow">Which day did you wake up?
            <input type="date" max={now} defaultValue={day} onChange={(e) => e.target.value && e.target.value <= now && pick(e.target.value)} />
          </label>
        ) : <button type="button" className="link" onClick={() => setOther(true)}>Another night</button>}
        {saved && <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeNight(day); done?.(); }} text="its XP" />}
      </div>
    </form>
  );
}

export function GoalPart({ now }: { now: Day }) {
  const goal = goalOn(goals(), now);
  const [f, setF] = useState<{ hours: string; bedtime: string } | null>(null);
  if (!f) {
    return (
      <div className="goal">
        <div><span>Sleep goal</span><b>{goal.minutes % 60 ? long(goal.minutes) : `${goal.minutes / 60} hours`}</b></div>
        <div><span>Bedtime</span><b>{goal.bedtime}</b></div>
        <button className="link" onClick={() => setF({ hours: String(Math.round(goal.minutes / 0.6) / 100), bedtime: goal.bedtime })}>Change</button>
      </div>
    );
  }
  const m = Math.round(num(f.hours) * 60);
  const ready = m >= 180 && m <= 840 && isTime(f.bedtime);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (m !== goal.minutes || f.bedtime !== goal.bedtime) void saveGoal(m, f.bedtime);
    setF(null);
  };
  return (
    <form className="goal" onSubmit={submit}>
      <div className="times">
        <div className="field"><small>Hours of sleep</small><Stepper label="Hours of sleep" value={f.hours} step={0.25} onChange={(hours) => setF({ ...f, hours })} /></div>
        <Time label="Bedtime" value={f.bedtime} onChange={(bedtime) => setF({ ...f, bedtime })} />
      </div>
      <p className="muted small">{ready ? 'This counts from last night on. Earlier nights keep the goal they had.' : 'Choose between 3 and 14 hours, and a bedtime.'}</p>
      <div className="form-foot"><button className="primary" disabled={!ready}>Save</button><button type="button" className="quiet" onClick={() => setF(null)}>Cancel</button></div>
    </form>
  );
}

export const RANGES: { id: Range; name: string }[] = [{ id: 'week', name: 'Week' }, { id: 'month', name: 'Month' }, { id: 'year', name: 'Year' }];
export const Ranges = ({ value, onPick }: { value: Range; onPick: (r: Range) => void }) => <Segments label="Period" options={RANGES} value={value} onPick={onPick} />;

/** Every night from bedtime to waking up. */
export function Chart({ now, range, picked, pick, width: W, height: H }: { now: Day; range: Range; picked?: Day; pick: (day: Day) => void; width: number; height: number }) {
  const [over, setOver] = useState<number | null>(null);
  const bars = columns(nights(), goals(), now, range);
  const goal = goalOn(goals(), now), bed = fromNoon(goal.bedtime);
  const { from, to, lines } = hours(bars, goal.bedtime);
  const L = 50, T = 8, B = H - 30;
  const y = (m: number) => T + ((m - from) / (to - from)) * (B - T);
  const slot = (W - L) / bars.length, width = Math.min(26, slot * 0.58);
  return (
    <>
      <svg className="line-chart nights" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={bars.filter((b) => b.from !== undefined).map((b) => b.text).join('. ')}>
        {lines.map((m) => <g key={m}><line className="gridline" x1={L} x2={W} y1={y(m)} y2={y(m)} /><text x="0" y={y(m) + 4}>{noonClock(m)}</text></g>)}
        <rect className="bedtime" x={L} width={W - L} y={y(bed - LEEWAY)} height={y(bed + LEEWAY) - y(bed - LEEWAY)} />
        <line className="bedtime-line" x1={L} x2={W} y1={y(bed)} y2={y(bed)} />
        {bars.map((b, i) => {
          const x = L + i * slot;
          return (
            <g key={b.key} className={b.day ? 'night-slot' : undefined} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} onClick={() => b.day && pick(b.day)}>
              <rect x={x} y="0" width={slot} height={H} fill="transparent" />
              {b.from !== undefined && <rect className={`step-bar ${b.bright ? 'bright' : ''} ${over === i || b.day === picked && !!picked ? 'now' : ''}`} x={x + (slot - width) / 2} y={y(b.from)} width={width} height={y(b.to!) - y(b.from)} rx={width / 2.6} />}
              {b.label && <text x={i === bars.length - 1 ? Math.min(x + slot / 2, W - 19) : x + slot / 2} y={H - 6} textAnchor="middle">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      <div className="chart-foot"><span className={over === null ? 'muted' : ''}>{over === null || !bars[over] ? `Bright ${range === 'year' ? 'months' : 'nights'} reached your goal. The purple band is your bedtime, with half an hour either way.` : bars[over].text}</span></div>
    </>
  );
}

