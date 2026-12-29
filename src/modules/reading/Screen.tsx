import { useState } from 'react';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Dialog, Panel } from '../../ui/parts';
import { books, sessions } from './data';
import { LogForm, ReadingForm, title } from './form';
import { finishedIn, type Range, type State } from './logic';
import { Chart, Consistency, GoalPart, Grid, Now, Ranges, Shelf, YearPart, type Asked } from './parts';

export function Screen() {
  useStore();
  const now = useToday();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [shelf, setShelf] = useState<State | null>(null);
  const [range, setRange] = useState<Range>('weeks');
  const [picked, setPicked] = useState<string | null>(null);
  const reading = books().filter((b) => b.state === 'reading').sort((a, b) => b.at - a.at);
  const newest = [...sessions()].sort((a, b) => b.at - a.at).find((s) => reading.some((b) => b.id === s.book))?.book;
  const book = reading.find((b) => b.id === picked) ?? reading.find((b) => b.id === newest) ?? reading[0];
  const done = finishedIn(books(), now.slice(0, 4)), want = books().filter((b) => b.state === 'want');
  return (
    <div className="reading">
      <div className="reading-side">
        <Panel title="Reading now" side={<button className="link" onClick={() => setAsked({ kind: 'edit' })}>+ Add a book</button>}><Now open={setAsked} /></Panel>
        {book && (
          <Panel title="Log reading">
            {reading.length > 1 && <div className="choices">{reading.map((b) => <button key={b.id} aria-pressed={b.id === book.id} onClick={() => setPicked(b.id)}>{b.title}</button>)}</div>}
            <LogForm key={`${book.id} ${sessions().filter((s) => s.book === book.id).map((s) => s.id + s.page)}`} book={book} />
          </Panel>
        )}
        <Panel><YearPart now={now} /><div className="divided"><GoalPart now={now} /></div></Panel>
      </div>
      <div className="reading-main">
        <Panel title="Your reading" side={<Ranges value={range} onPick={setRange} />}><Chart now={now} range={range} width={770} height={230} /></Panel>
        <div className="columns">
          <Panel title="Consistency"><Consistency now={now} open={setAsked} /></Panel>
          <Panel title={`Finished in ${now.slice(0, 4)}`} side={<button className="link" onClick={() => setShelf(done.length || !want.length ? 'finished' : 'want')}>All books</button>}>
            {done.length ? <Grid list={done.slice(0, 6)} open={setAsked} /> : <p className="muted">Finished books end up here.</p>}
            {want.length > 0 && <button className="link else" onClick={() => setShelf('want')}>{want.length} on your want to read list</button>}
          </Panel>
        </div>
      </div>
      {asked ? <Dialog key="asked" title={title(asked)} onClose={() => setAsked(null)}><ReadingForm asked={asked} open={setAsked} done={() => setAsked(null)} /></Dialog>
        : shelf && <Dialog key="shelf" title="Your books" big onClose={() => setShelf(null)}><Shelf state={shelf} pick={setShelf} open={setAsked} /></Dialog>}
    </div>
  );
}
