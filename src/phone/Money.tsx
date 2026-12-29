import { useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { entries, repeats } from '../modules/money/data';
import { MoneyForm, subtitle, title } from '../modules/money/form';
import { monthOf, waiting, type Month } from '../modules/money/logic';
import { Eye, Finish, GoalPart, Group, Lately, Months, Move, Summary, Waiting, YearChart, type Asked } from '../modules/money/parts';
import { Panel, Segments } from '../ui/parts';

export function Amount({ asked, open, close }: { asked: Asked; open: (a: Asked) => void; close: () => void }) {
  useStore();
  return (
    <>
      <header className="top"><div><small>{subtitle(asked)}</small><h1>{title(asked)}</h1></div><button className="link" onClick={close}>Cancel</button></header>
      <MoneyForm asked={asked} keys open={open} done={close} />
    </>
  );
}

export function Money({ light, open, level, month: picked, pick: pickMonth }: { light: ReactNode; open: (a: Asked) => void; level: number; month: Month | null; pick: (m: Month | null) => void }) {
  useStore();
  const now = useToday(), current = monthOf(now), thisYear = Number(now.slice(0, 4));
  const [view, setView] = useState<'month' | 'year'>('month');
  const [y, setY] = useState(thisYear);
  const month = picked ?? current;
  const pick = (m: Month) => { pickMonth(m >= current ? null : m); setView('month'); window.scrollTo(0, 0); };
  return (
    <>
      <header className="top"><div><small>Level {level}</small><h1>Money</h1></div><div className="row"><Eye />{light}</div></header>
      <div className="amount-form"><Segments label="Period" options={[{ id: 'month', name: 'Month' }, { id: 'year', name: 'Year' }] as const} value={view} onPick={setView} /></div>
      {view === 'month' ? (
        <>
          <Panel><Summary month={month} now={now} pick={pick} /><Finish month={month} now={now} /></Panel>
          {waiting(repeats(), entries(), month).length > 0 && <Panel><Waiting month={month} open={open} /></Panel>}
          {(['out', 'invested', 'in'] as const).map((side) => <Panel key={side}><Group side={side} month={month} open={open} /></Panel>)}
          <Panel title={month === current ? 'Added lately' : 'Added that month'}><Lately key={month} month={month} open={open} most={5} /></Panel>
        </>
      ) : (
        <>
          <Panel><Move name={String(y)} what="Year" back={() => setY(y - 1)} on={y < thisYear ? () => setY(y + 1) : undefined} /><YearChart y={y} now={now} pick={pick} width={326} height={200} /></Panel>
          <Panel title="Your goal"><GoalPart now={now} /><Months y={y} now={now} pick={pick} /></Panel>
        </>
      )}
    </>
  );
}
