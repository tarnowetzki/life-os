import { useState } from 'react';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Dialog, Panel } from '../../ui/parts';
import { MoneyForm, subtitle, title } from './form';
import { entries, repeats } from './data';
import { monthOf, waiting, type Month } from './logic';
import { Eye, Finish, GoalPart, Group, Lately, Months, Move, Summary, Waiting, YearChart, type Asked } from './parts';

export function Screen() {
  useStore();
  const now = useToday(), current = monthOf(now);
  const [picked, setPicked] = useState<Month | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const month = picked ?? current;
  const [shown, setShown] = useState<number | null>(null);
  const thisYear = Number(now.slice(0, 4)), y = shown ?? thisYear;
  const pick = (m: Month) => setPicked(m >= current ? null : m);
  return (
    <div className="money">
      <div className="money-side">
        <Panel><Summary month={month} now={now} pick={pick} /><Finish month={month} now={now} /></Panel>
        {waiting(repeats(), entries(), month).length > 0 && <Panel><Waiting month={month} open={setAsked} /></Panel>}
        <Panel><Group side="out" month={month} open={setAsked} /></Panel>
        <Panel><Group side="in" month={month} open={setAsked} /></Panel>
      </div>
      <div className="money-main">
        <Panel title="Your year" side={<div className="year-side"><Eye /><Move name={String(y)} what="Year" back={() => setShown(y - 1)} on={y < thisYear ? () => setShown(y + 1 === thisYear ? null : y + 1) : undefined} /></div>}>
          <YearChart y={y} now={now} pick={pick} width={770} height={250} />
        </Panel>
        <div className="columns">
          <Panel title="Your goal"><GoalPart now={now} /><Months y={y} now={now} pick={pick} /></Panel>
          <Panel><Group side="invested" month={month} open={setAsked} /><h2 className="lately">Added {month === current ? 'lately' : 'that month'}</h2><Lately key={month} month={month} open={setAsked} most={6} /></Panel>
        </div>
      </div>
      {asked && <Dialog title={title(asked)} onClose={() => setAsked(null)}><small className="under">{subtitle(asked)}</small><MoneyForm asked={asked} open={setAsked} done={() => setAsked(null)} /></Dialog>}
    </div>
  );
}
