import { useEffect, useState, type ReactNode } from 'react';
import { addDays, shortDay, type Day } from '../core/dates';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { checkInOf, checkIns } from '../modules/mood/data';
import { EVENING, inWords, MOODS, summary, type Range } from '../modules/mood/logic';
import { Calendar, Chart, dayName, Face, Faces, MoodForm, Together } from '../modules/mood/parts';
import { CaffeineForm, DayChart, DayList, EnergyForm, Quick, type Logging } from '../modules/mood/day';
import { RANGES } from '../modules/sleep/parts';
import { Panel, Segments } from '../ui/parts';

/** Which day to fill in, and the face that was tapped. */
export interface Asked {
  day: Day;
  mood?: number;
}

/** Asks about today in the evening, until it is filled in. */
export function MoodCard({ now, open, always }: { now: Day; open: (a: Asked) => void; always?: boolean }) {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const check = () => setHour(new Date().getHours());
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (checkInOf(now) || (!always && hour < EVENING)) return null;
  return <Panel><b>How was today?</b><Faces onPick={(mood) => open({ day: now, mood })} /></Panel>;
}

export function CheckIn({ asked, close }: { asked: Asked; close: () => void }) {
  useStore();
  const now = useToday();
  const [day, setDay] = useState(asked.day);
  return (
    <>
      <header className="top"><h1>{dayName(day, now)}</h1><button className="link" onClick={close}>Cancel</button></header>
      <MoodForm key={day} day={day} now={now} first={day === asked.day ? asked.mood : undefined} pick={setDay} done={close} />
    </>
  );
}

export function Log({ logging: { kind, day, id }, close }: { logging: Logging; close: () => void }) {
  useStore();
  const now = useToday();
  const Form = kind === 'caffeine' ? CaffeineForm : EnergyForm;
  return (
    <>
      <header className="top"><div>{day !== now && <small>{shortDay(day)}</small>}<h1>{kind === 'caffeine' ? 'Caffeine' : 'Energy'}</h1></div><button className="link" onClick={close}>Cancel</button></header>
      <Form day={day} now={now} id={id} done={close} />
    </>
  );
}

export function Mood({ light, open, log, level, day: picked, pick: pickDay }: { light: ReactNode; open: (a: Asked) => void; log: (l: Logging) => void; level: number; day: Day | null; pick: (day: Day | null) => void }) {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<Range | 'day'>('day');
  const day = picked ?? now;
  const move = (n: number) => pickDay(addDays(day, n) === now ? null : addDays(day, n));
  const c = checkInOf(now);
  const pick = (day: Day) => open({ day });
  return (
    <>
      <header className="top"><div><small>Level {level}</small><h1>Mood</h1></div>{light}</header>
      {c ? (
        <Panel className="ask"><Face mood={c.mood} size={46} /><span className="grow"><b>{MOODS[c.mood - 1]}</b>{inWords(c).map((t) => <small key={t}>{t}</small>)}</span><button className="link" onClick={() => pick(now)}>Edit</button></Panel>
      ) : <MoodCard now={now} open={open} always />}
      <Panel>
        <div><Segments label="Period" options={[{ id: 'day', name: 'Day' }, ...RANGES]} value={range} onPick={setRange} /></div>
        {range === 'day' ? (
          <>
            <div className="day-move"><button className="round" aria-label="Day before" onClick={() => move(-1)}>‹</button><b>{day === now ? 'Today' : shortDay(day)}</b><button className="round" aria-label="Day after" disabled={day >= now} onClick={() => move(1)}>›</button></div>
            <DayChart day={day} width={326} height={210} />
            <Quick day={day} open={log} />
            <DayList day={day} open={log} />
          </>
        ) : <>
        {range === 'month' ? <Calendar now={now} pick={pick} /> : <Chart now={now} range={range} pick={pick} width={326} height={220} />}
        <small>{summary(checkIns(), now, range) ?? 'No days filled in for this period.'}</small>
        </>}
      </Panel>
      <Panel title="What goes together"><Together /></Panel>
    </>
  );
}
