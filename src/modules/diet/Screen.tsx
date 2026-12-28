import { useEffect, useRef, useState, type ReactNode } from 'react';
import { longDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Dialog, Panel } from '../../ui/parts';
import { Ranges } from '../sleep/parts';
import { MEALS, mealAt, type MealId, type Range } from './logic';
import { Adder, Balance, Chart, DayPick, GoalPart, Meal, stepFor, type Step } from './parts';

/** Puts the cursor in the first field of every step. */
function Body({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.querySelector('input')?.focus(), []);
  return <div className="adder" ref={ref}>{children}</div>;
}

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<Day | null>(null);
  const [range, setRange] = useState<Range>('month');
  const [adding, setAdding] = useState<{ meal: MealId; start: Step } | null>(null);
  const day = picked ?? now;
  const pick = (d: Day) => setPicked(d === now ? null : d);
  const open = (start: Step, meal = mealAt(new Date().getHours())) => setAdding({ meal, start });
  const recent: Step = { at: 'pick', tab: 'recent' };
  const close = () => setAdding(null);
  const frame = (title: string, note: string, back: { text: string; go: () => void }, children: ReactNode) => (
    <Dialog title={title} onClose={close}>
      <Body key={title}>
        {note && <p className="muted">{note}</p>}
        {children}
      </Body>
      <button className="link adder-back" onClick={back.go}>{back.text}</button>
    </Dialog>
  );
  return (
    <div className="columns diet">
      <div className="diet-days">
        <Panel title={longDay(day)} side={<DayPick key={day} now={now} day={day} pick={pick} />}>
          <div className="food-bar">
            <button className="search-button" onClick={() => open(recent)}>Search for food</button>
            <button className="quiet" onClick={() => open({ at: 'quick' })}>Quick add</button>
            <button className="quiet" onClick={() => open({ at: 'pick', tab: 'dishes' })}>My meals</button>
          </div>
        </Panel>
        <div className="meals">{MEALS.map((m) => <Meal key={m} day={day} meal={m} add={() => open(recent, m)} edit={(e) => open(stepFor(e), m)} />)}</div>
      </div>
      <div className="diet-side">
        <Panel title={day === now ? 'Today' : longDay(day)}><Balance day={day} size={150} /></Panel>
        <Panel title="Calories" side={<Ranges value={range} onPick={setRange} />}>
          <Chart now={now} range={range} picked={picked ?? undefined} pick={pick} width={408} height={206} />
          <div className="divided"><GoalPart now={now} /></div>
        </Panel>
      </div>
      {adding && <Adder day={day} meal={adding.meal} start={adding.start} frame={frame} close={close} />}
    </div>
  );
}
