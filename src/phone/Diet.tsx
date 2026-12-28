import { useState, type ReactNode } from 'react';
import { longDay, type Day } from '../core/dates';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { isCode, MEALS, type MealId, type Range } from '../modules/diet/logic';
import { Adder, Balance, Chart, DayPick, GoalPart, Meal, stepFor, type Step } from '../modules/diet/parts';
import { Ranges } from '../modules/sleep/parts';
import { Panel } from '../ui/parts';
import { Camera, fromPhoto, type Look } from './camera';

const bars: Look = async (picture) => (await import('./barcode')).bars(picture);

function Scanner({ found }: { found: (code: string) => void }) {
  const [problem, setProblem] = useState('');
  const [camera, setCamera] = useState(true);
  const [typed, setTyped] = useState<string | null>(null);
  const photo = async (file?: File) => {
    if (!file) return;
    const code = await fromPhoto(file, bars).catch(() => null);
    if (code && isCode(code)) found(code);
    else setProblem('There was no barcode to read in that photo. Hold the phone straight above it and keep it sharp.');
  };
  return (
    <div className="add-form">
      {camera && <Camera look={bars} fits={isCode} most={1280} found={found} failed={(t) => { setCamera(false); setProblem(t); }} />}
      {problem ? <p className="notice" role="alert">{problem}</p> : <p className="muted">Hold the barcode inside the corners.</p>}
      <label className="link photo">Take a photo of it instead<input type="file" accept="image/*" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {typed === null ? <button className="link" onClick={() => setTyped('')}>Type the number instead</button> : (
        <form onSubmit={(e) => { e.preventDefault(); if (isCode(typed)) found(typed); else setProblem('That number is not complete, or one digit is wrong.'); }}>
          <label>The number under the barcode<input inputMode="numeric" autoFocus autoComplete="off" value={typed} onChange={(e) => { setTyped(e.target.value.replace(/\D/g, '').slice(0, 14)); setProblem(''); }} /></label>
          <button className="primary save" disabled={typed.length < 8}>Look it up</button>
        </form>
      )}
    </div>
  );
}

export interface Adding {
  day: Day;
  meal: MealId;
  start: Step;
}
export function AddFood({ adding, close }: { adding: Adding; close: () => void }) {
  const frame = (title: string, note: string, back: { text: string; go: () => void }, children: ReactNode) => (
    <>
      <header className="top"><div>{note && <small>{note}</small>}<h1>{title}</h1></div><button className="link" onClick={back.go}>{back.text}</button></header>
      {children}
    </>
  );
  return <Adder {...adding} frame={frame} close={close} scanner={(found) => <Scanner found={found} />} />;
}

export function Diet({ light, day: picked, pick, open }: { light: ReactNode; day: Day | null; pick: (day: Day | null) => void; open: (a: Adding) => void }) {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<Range>('week');
  const day = picked ?? now;
  const choose = (d: Day) => pick(d === now ? null : d);
  return (
    <>
      <header className="top"><div><small>{longDay(day)}</small><h1>Diet</h1></div>{light}</header>
      <Panel><Balance day={day} size={132} /></Panel>
      {MEALS.map((meal) => <Meal key={meal} day={day} meal={meal} add={() => open({ day, meal, start: { at: 'pick', tab: 'recent' } })} edit={(e) => open({ day, meal, start: stepFor(e) })} />)}
      <Panel>
        <div className="row"><span className="grow"><Ranges value={range} onPick={setRange} /></span></div>
        <Chart now={now} range={range} picked={picked ?? undefined} pick={(d) => { choose(d); window.scrollTo(0, 0); }} width={326} height={190} />
        <div><DayPick key={day} now={now} day={day} pick={choose} /></div>
        <div className="divided"><GoalPart now={now} /></div>
      </Panel>
    </>
  );
}
