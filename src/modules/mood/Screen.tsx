import { useState } from 'react';
import { longDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Panel } from '../../ui/parts';
import { Ranges } from '../sleep/parts';
import { checkInOf, checkIns } from './data';
import { summary, type Range } from './logic';
import { Calendar, Chart, dayName, MoodForm, Together } from './parts';

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<Day | null>(null);
  const [range, setRange] = useState<Range>('month');
  const day = picked ?? now;
  const pick = (d: Day) => setPicked(d === now ? null : d);
  return (
    <div className="columns mood">
      <Panel title={dayName(day, now)} side={day === now ? longDay(now) : <button className="link" onClick={() => setPicked(null)}>Back to today</button>}>
        <MoodForm key={`${day} ${JSON.stringify(checkInOf(day))}`} day={day} now={now} pick={pick} />
      </Panel>
      <div className="mood-side">
        <Panel title="Mood and energy" side={<Ranges value={range} onPick={setRange} />}>
          <p className="muted">{summary(checkIns(), now, range) ?? (checkIns().length ? 'No days filled in for this period.' : 'Fill in your first day, and it shows up here.')}</p>
          <Chart now={now} range={range} pick={pick} width={800} height={250} />
        </Panel>
        <div className="columns">
          <Panel title="Your last five weeks"><Calendar now={now} picked={day} pick={pick} /></Panel>
          <Panel title="What goes together"><Together /></Panel>
        </div>
      </div>
    </div>
  );
}
