import { useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { books } from '../modules/reading/data';
import { ReadingForm, title } from '../modules/reading/form';
import { type Range, type State } from '../modules/reading/logic';
import { Chart, Consistency, GoalPart, Now, Ranges, Shelf, YearPart, type Asked } from '../modules/reading/parts';
import { Panel } from '../ui/parts';

export function BookPage({ asked, open, close }: { asked: Asked; open: (a: Asked) => void; close: () => void }) {
  useStore();
  return (
    <>
      <header className="top"><h1>{title(asked)}</h1><button className="link" onClick={close}>{asked.kind === 'book' ? 'Close' : 'Cancel'}</button></header>
      <ReadingForm asked={asked} open={open} done={close} />
    </>
  );
}

export function Reading({ light, open, level, shelf, pick }: { light: ReactNode; open: (a: Asked) => void; level: number; shelf: State | null; pick: (s: State | null) => void }) {
  useStore();
  const now = useToday();
  const [range, setRange] = useState<Range>('weeks');
  if (shelf) {
    return (
      <>
        <header className="top"><h1>Your books</h1><button className="link" onClick={() => pick(null)}>Back</button></header>
        <Shelf state={shelf} pick={pick} open={open} />
      </>
    );
  }
  return (
    <>
      <header className="top"><div><small>Level {level}</small><h1>Reading</h1></div>{light}</header>
      <Panel>
        <Now open={open} button />
        <div className="between"><button className="link else" onClick={() => open({ kind: 'edit' })}>+ Add a book</button>{books().length > 0 && <button className="link else" onClick={() => pick(books().some((b) => b.state === 'finished') ? 'finished' : 'reading')}>All books</button>}</div>
      </Panel>
      <Panel><div><Ranges value={range} onPick={setRange} /></div><Chart now={now} range={range} width={326} height={180} /></Panel>
      <Panel><YearPart now={now} /><div className="divided"><GoalPart now={now} /></div></Panel>
      <Panel title="Consistency"><Consistency now={now} open={open} /></Panel>
    </>
  );
}
