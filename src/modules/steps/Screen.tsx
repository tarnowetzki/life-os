import { useState, type FormEvent, type ReactNode } from 'react';
import { when } from '../../core/dates';
import { allSteps, daySteps, goals, saveGoal, steps as phone } from '../../core/steps';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { num, Panel, Segments, Stepper } from '../../ui/parts';
import { columns, goalOn, reachedIn, weekAverage, type Column } from './logic';

const n = (v: number) => v.toLocaleString('en-GB');
const RANGES = [{ id: 'week', name: 'Week' }, { id: 'month', name: 'Month' }, { id: 'year', name: 'Year' }] as const;

export function Screen() {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('month');
  const [editing, setEditing] = useState(false);
  const all = allSteps(), aims = goals(), goal = goalOn(aims, now);
  if (!all.length) {
    return (
      <Panel title="Steps">
        <p className="muted prose">Your iPhone can send your steps here every day. Set it up in Settings, under iPhone steps.</p>
      </Panel>
    );
  }
  const today = daySteps(now), left = goal - (today?.steps ?? 0), average = weekAverage(all, now);
  const count = reachedIn(all, aims, now, { week: 7, month: 30, year: 365 }[range]);
  return (
    <Panel title="Steps" side={<Segments label="Period" options={RANGES} value={range} onPick={setRange} />}>
      <div className="sums">
        <div><span className="big">{n(today?.steps ?? 0)}</span><small>steps today, {left > 0 ? `${n(left)} to go` : 'goal reached'}</small></div>
        {average !== null && <div><span className="sum">{n(average)}</span><small>a day, last 7 days</small></div>}
        <div><span className="sum">{count.reached} of {count.of}</span><small>days reached the goal</small></div>
        <div><span className="sum">{n(today?.kcal ?? 0)} kcal</span><small>from moving today</small></div>
      </div>
      <Bars bars={columns(all, aims, now, range)} goal={goal} foot={phone.view.on && phone.view.last ? `From your iPhone, last sent ${when(phone.view.last)}` : ''}>
        {!editing && <button className="link" onClick={() => setEditing(true)}>Change goal</button>}
      </Bars>
      {editing && <GoalForm goal={goal} close={() => setEditing(false)} />}
    </Panel>
  );
}

function Bars({ bars, goal, foot, children }: { bars: Column[]; goal: number; foot: string; children: ReactNode }) {
  const [over, setOver] = useState<number | null>(null);
  const W = 800, H = 236, L = 50, T = 12, B = 204;
  const top = Math.max(goal * 1.25, ...bars.map((b) => b.value ?? 0));
  const y = (v: number) => B - (v / top) * (B - T);
  const slot = (W - L) / bars.length, width = Math.min(46, slot * 0.68);
  return (
    <>
      <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={bars.filter((b) => b.value !== null).map((b) => b.text).join('. ')}>
        <text x="0" y={B}>0</text>
        {bars.map((b, i) => {
          const x = L + i * slot + (slot - width) / 2;
          return (
            <g key={b.key} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)}>
              <rect x={L + i * slot} y="0" width={slot} height={H} fill="transparent" />
              {!!b.value && <rect className={`step-bar ${b.bright ? 'bright' : ''} ${b.now || over === i ? 'now' : ''}`} x={x} y={y(b.value)} width={width} height={B - y(b.value)} rx="3" />}
              {b.label && <text x={i === bars.length - 1 ? Math.min(x + width / 2, W - 20) : x + width / 2} y="226" textAnchor="middle">{b.label}</text>}
            </g>
          );
        })}
        <line className="goal-line" x1={L - 4} x2={W} y1={y(goal)} y2={y(goal)} />
        <text className="goal-text" x="0" y={y(goal) + 4}>{n(goal)}</text>
      </svg>
      <div className="chart-foot"><span className={over === null ? 'muted' : ''}>{over === null ? foot : bars[over]?.text}</span>{children}</div>
    </>
  );
}

function GoalForm({ goal, close }: { goal: number; close: () => void }) {
  const [text, setText] = useState(String(goal));
  const value = Math.round(num(text));
  const ready = value >= 500 && value <= 100_000;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (value !== goal) void saveGoal(value);
    close();
  };
  return (
    <form className="divided" onSubmit={submit}>
      <div className="field-line">
        <Stepper label="Steps a day" value={text} step={500} onChange={setText} />
        <button className="primary" disabled={!ready}>Save</button>
        <button type="button" className="quiet" onClick={close}>Cancel</button>
      </div>
      <p className="muted small">{ready ? 'The new goal counts from today. Earlier days keep the goal they had.' : 'Choose a goal between 500 and 100,000 steps.'}</p>
    </form>
  );
}
