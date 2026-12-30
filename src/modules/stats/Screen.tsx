import { useState } from 'react';
import { saveWeight, weights } from '../../core/body';
import { addDays, daysBetween, longDay, shortDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { num, Panel, Segments, Stepper } from '../../ui/parts';
import { WeightGoal } from '../../goals/WeightGoal';
import { change, trend } from './logic';

const SPANS = [{ id: 30, name: 'Month' }, { id: 91, name: '3 months' }, { id: 365, name: 'Year' }, { id: 0, name: 'All' }] as const;

export function Screen() {
  useStore();
  const now = useToday();
  return (
    <div className="columns">
      <Weight key={weights().at(-1)?.kg} now={now} />
      <WeightGoal now={now} />
      <WeightChart now={now} />
    </div>
  );
}

function Weight({ now }: { now: Day }) {
  const all = weights(), last = all.at(-1);
  const [text, setText] = useState(last ? String(last.kg) : '');
  const kg = Math.round(num(text) * 10) / 10;
  const ready = kg >= 20 && kg <= 400;
  const change4 = change(all);
  return (
    <Panel title="Weight" side={last && (last.day === now ? 'Added today' : `Last: ${shortDay(last.day)}`)}>
      {last && <span className="big weight">{last.kg} <small>kg</small></span>}
      {change4 && <p>{change4}</p>}
      <p className="muted small">{last ? 'Weight goes up and down a little from day to day. The line in the chart evens that out.' : 'Add your weight whenever you step on a scale. Gym uses the same number for your strength rank.'}</p>
      <form className="panel-foot" onSubmit={(e) => { e.preventDefault(); if (ready) void saveWeight(kg); }}>
        <p className="muted">{last?.day === now ? 'Wrong number? Save it again.' : 'Weighed yourself today? Add it here.'}</p>
        <div className="field-line"><Stepper label="Your weight today, kg" value={text} step={0.1} onChange={setText} /><button className="primary" disabled={!ready}>Save</button></div>
      </form>
    </Panel>
  );
}

function WeightChart({ now }: { now: Day }) {
  const [span, setSpan] = useState<number>(91);
  const [over, setOver] = useState<number | null>(null);
  const all = weights();
  if (all.length < 2) return <Panel className="full" title="Weight over time"><p className="muted">{all.length ? 'Your chart starts with your second weighing.' : 'Your weight will show up here once you add it.'}</p></Panel>;
  const first = span ? addDays(now, -span) : all[0].day;
  const shown = all.filter((w) => w.day >= first);
  const W = 1240, H = 236, L = 56, R = 24, T = 14, B = 200;
  const long = Math.max(1, daysBetween(first, now));
  const values = shown.map((w) => w.kg);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (Math.max(...values) - Math.min(...values)) / s <= 4) ?? 100;
  const low = Math.floor(Math.min(...values) / step - 0.2) * step, high = Math.ceil(Math.max(...values) / step + 0.2) * step;
  const x = (day: Day) => L + (daysBetween(first, day) / long) * (W - L - R);
  const y = (v: number) => T + ((high - v) / (high - low)) * (B - T);
  const line = shown.map((w, i) => `${i ? 'L' : 'M'}${x(w.day).toFixed(1)} ${y(trend(all, w.day)).toFixed(1)}`).join('');
  const point = over === null ? null : shown[over];
  return (
    <Panel className="full" title="Weight over time" side={<Segments label="Period" options={SPANS} value={span} onPick={(s) => { setSpan(s); setOver(null); }} />}>
      {!shown.length ? <p className="muted">No weight added in this period.</p> : (
        <>
          <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={shown.map((w) => `${shortDay(w.day)}: ${w.kg} kg`).join('. ')}>
            {Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step).map((v) => (
              <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className="gridline" /><text x="0" y={y(v) + 4}>{Math.round(v * 10) / 10} kg</text></g>
            ))}
            <path d={line} className="line-glow" /><path d={line} className="line" />
            {shown.map((w, i) => (
              <g key={w.day} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)}>
                <circle cx={x(w.day)} cy={y(w.kg)} r="14" fill="transparent" /><circle className="weighed" cx={x(w.day)} cy={y(w.kg)} r={over === i ? 6 : 4} />
              </g>
            ))}
            {[0, 1, 2, 3, 4].map((i) => { const day = addDays(first, Math.round((long * i) / 4)); return <text key={i} x={x(day)} y="226" textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{i === 4 ? 'Today' : shortDay(day)}</text>; })}
          </svg>
          <div className="chart-foot"><span className={point ? '' : 'muted'}>{point ? `${longDay(point.day)}: ${point.kg} kg` : 'Dots are what you added. The line shows the direction.'}</span></div>
        </>
      )}
    </Panel>
  );
}
