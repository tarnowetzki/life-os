import { useState } from 'react';
import { longDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Panel } from '../../ui/parts';
import { goals, nightOf, nights } from './data';
import { goalOn, long, summary, type Range } from './logic';
import { Chart, GoalPart, NightForm, nightName, Ranges } from './parts';

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<Day | null>(null);
  const [range, setRange] = useState<Range>('month');
  const day = picked ?? now;
  const s = summary(nights(), goals(), now, range);
  const aim = goalOn(goals(), now).minutes;
  return (
    <div className="columns sleep">
      <Panel title={nightName(day, now)} side={day === now ? longDay(now) : <button className="link" onClick={() => setPicked(null)}>Back to last night</button>}>
        <NightForm key={`${day} ${JSON.stringify(nightOf(day))}`} day={day} now={now} pick={(d) => setPicked(d === now ? null : d)} />
        <div className="divided"><GoalPart now={now} /></div>
      </Panel>
      <Panel className="wide" title="Your nights" side={<Ranges value={range} onPick={setRange} />}>
        {s ? (
          <div className="sums">
            <div><span className="sum">{long(s.average)}</span><small>average night</small></div>
            <div><span className="sum">{s.enough} of {s.of}</span><small>nights reached {aim % 60 ? 'your goal' : `${aim / 60} hours`}</small></div>
            <div><span className="sum">{s.onTime} of {s.of}</span><small>nights in bed on time</small></div>
            <div><span className="sum">{s.quality}</span><small>usual quality</small></div>
          </div>
        ) : <p className="muted">{nights().length ? 'No nights filled in for this period.' : 'Fill in your first night, and it shows up here.'}</p>}
        <Chart now={now} range={range} picked={picked ?? undefined} pick={(d) => setPicked(d === now ? null : d)} width={800} height={430} />
      </Panel>
    </div>
  );
}
