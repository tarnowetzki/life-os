import { useState, type ReactNode } from 'react';
import type { Day } from '../core/dates';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { goals, nightOf, nights } from '../modules/sleep/data';
import { long, QUALITY, slept, summary, type Range } from '../modules/sleep/logic';
import { Chart, GoalPart, Length, NightForm, nightName, Ranges } from '../modules/sleep/parts';
import { Panel } from '../ui/parts';

/** Asks about last night until it is filled in. */
export function SleepCard({ now, open }: { now: Day; open: () => void }) {
  if (nightOf(now)) return null;
  return <Panel className="ask"><span className="grow"><b>How did you sleep?</b><small>Fill in last night</small></span><button className="primary" onClick={open}>Fill in</button></Panel>;
}

export function Night({ first, close }: { first: Day; close: () => void }) {
  useStore();
  const now = useToday();
  const [day, setDay] = useState(first);
  return (
    <>
      <header className="top"><h1>{nightName(day, now)}</h1><button className="link" onClick={close}>Cancel</button></header>
      <NightForm key={day} day={day} now={now} pick={setDay} done={close} />
    </>
  );
}

export function Sleep({ light, open, level }: { light: ReactNode; open: (day: Day) => void; level: number }) {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<Range>('week');
  const last = nightOf(now), s = summary(nights(), goals(), now, range);
  return (
    <>
      <header className="top"><div><small>Level {level}</small><h1>Sleep</h1></div>{light}</header>
      {last ? (
        <Panel>
          <div className="row"><span className="grow"><b>Last night</b><small>{last.bed} to {last.up}, {QUALITY[last.quality - 1].toLowerCase()}</small></span><button className="link" onClick={() => open(now)}>Edit</button></div>
          <Length minutes={slept(last)} />
        </Panel>
      ) : <SleepCard now={now} open={() => open(now)} />}
      <Panel>
        <div><Ranges value={range} onPick={setRange} /></div>
        <Chart now={now} range={range} pick={open} width={326} height={250} />
      </Panel>
      {s && (
        <Panel className="facts">
          <div><span>Average night</span><b>{long(s.average)}</b></div>
          <div><span>Reached your goal</span><b>{s.enough} of {s.of} nights</b></div>
          <div><span>In bed on time</span><b>{s.onTime} of {s.of} nights</b></div>
          <div><span>Usual quality</span><b>{s.quality}</b></div>
        </Panel>
      )}
      <Panel><GoalPart now={now} /></Panel>
    </>
  );
}
