import { useState } from 'react';
import { longDay, shortDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Dialog, Panel, Segments } from '../../ui/parts';
import { RANGES } from '../sleep/parts';
import { total } from './caffeine';
import { checkInOf, checkIns, drinks } from './data';
import { CaffeineForm, DayChart, DayList, EnergyForm, type Logging } from './day';
import { summary, type Range } from './logic';
import { Calendar, Chart, dayName, MoodForm, Together } from './parts';

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<Day | null>(null);
  const [range, setRange] = useState<Range | 'day'>('day');
  const [open, setOpen] = useState<Logging | null>(null);
  const day = picked ?? now;
  const pick = (d: Day) => setPicked(d === now ? null : d);
  const mg = total(drinks(), day);
  const back = <button className="link" onClick={() => setPicked(null)}>Back to today</button>;
  return (
    <div className="columns mood">
      <div className="mood-left">
        <Panel title="Caffeine" side={`${mg} mg ${day === now ? 'today' : `on ${shortDay(day)}`}`}><CaffeineForm key={day} day={day} now={now} /></Panel>
        <Panel title="Energy" side={day === now ? undefined : shortDay(day)}><EnergyForm key={day} day={day} now={now} /></Panel>
        <Panel title={dayName(day, now)} side={day === now ? longDay(now) : back}>
          <MoodForm key={`${day} ${JSON.stringify(checkInOf(day))}`} day={day} now={now} brief pick={pick} />
        </Panel>
      </div>
      <div className="mood-side">
        <Panel title={range === 'day' ? (day === now ? 'Your day' : shortDay(day)) : 'Mood and energy'} side={<Segments label="Period" options={[{ id: 'day', name: 'Day' }, ...RANGES]} value={range} onPick={setRange} />}>
          {range === 'day' ? <DayChart day={day} width={800} height={290} /> : (
            <>
              <p className="muted">{summary(checkIns(), now, range) ?? (checkIns().length ? 'No days filled in for this period.' : 'Fill in your first day, and it shows up here.')}</p>
              <Chart now={now} range={range} pick={pick} width={800} height={250} />
            </>
          )}
        </Panel>
        <div className="columns">
          <Panel title={day === now ? 'Today' : shortDay(day)}>
            <DayList day={day} open={setOpen} />
          </Panel>
          <Panel title="Your last five weeks"><Calendar now={now} picked={day} pick={pick} /></Panel>
        </div>
        <Panel title="What goes together"><Together /></Panel>
      </div>
      {open && (
        <Dialog title={open.kind === 'caffeine' ? 'Change caffeine' : 'Change energy'} onClose={() => setOpen(null)}>
          {open.kind === 'caffeine' ? <CaffeineForm {...open} now={now} done={() => setOpen(null)} /> : <EnergyForm {...open} now={now} done={() => setOpen(null)} />}
          <button className="link" onClick={() => setOpen(null)}>Cancel</button>
        </Dialog>
      )}
    </div>
  );
}
