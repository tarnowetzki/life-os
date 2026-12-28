import { useEffect, useState, type ReactNode } from 'react';
import type { Day } from '../core/dates';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { checkInOf, checkIns } from '../modules/mood/data';
import { EVENING, inWords, MOODS, summary, type Range } from '../modules/mood/logic';
import { Calendar, Chart, dayName, Face, Faces, MoodForm, Together } from '../modules/mood/parts';
import { Ranges } from '../modules/sleep/parts';
import { Panel } from '../ui/parts';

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

export function Mood({ light, open, level }: { light: ReactNode; open: (a: Asked) => void; level: number }) {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<Range>('month');
  const c = checkInOf(now);
  const pick = (day: Day) => open({ day });
  return (
    <>
      <header className="top"><div><small>Level {level}</small><h1>Mood</h1></div>{light}</header>
      {c ? (
        <Panel className="ask"><Face mood={c.mood} size={46} /><span className="grow"><b>{MOODS[c.mood - 1]}</b>{inWords(c).map((t) => <small key={t}>{t}</small>)}</span><button className="link" onClick={() => pick(now)}>Edit</button></Panel>
      ) : <MoodCard now={now} open={open} always />}
      <Panel>
        <div><Ranges value={range} onPick={setRange} /></div>
        {range === 'month' ? <Calendar now={now} pick={pick} /> : <Chart now={now} range={range} pick={pick} width={326} height={220} />}
        <small>{summary(checkIns(), now, range) ?? 'No days filled in for this period.'}</small>
      </Panel>
      <Panel title="What goes together"><Together /></Panel>
    </>
  );
}
