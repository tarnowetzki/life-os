import { useState, type FormEvent } from 'react';
import { shortDay, today, type Day } from '../../core/dates';
import { num, Remove, Segments, Stepper } from '../../ui/parts';
import { bookOf, removeBook, removeSession, saveBook, saveSession, sessionOf, sessions } from './data';
import { count, howFar, KINDS, long, placeAt, STATES, walk, type Book, type Kind, type State } from './logic';
import { Cover, Entries, Progress, Stars, whole, type Asked, type Open } from './parts';

export function title(a: Asked): string {
  if (a.kind === 'edit') return a.id ? 'Change book' : 'Add a book';
  return bookOf(a.kind === 'log' ? a.book : a.id)?.title ?? 'Book';
}

interface Props {
  asked: Asked;
  open: Open;
  done: () => void;
}
export function ReadingForm({ asked: a, open, done }: Props) {
  if (a.kind === 'edit') return <BookForm id={a.id} state={a.state} open={open} done={done} />;
  const book = bookOf(a.kind === 'log' ? a.book : a.id);
  // Deleted on another device while it was open here.
  if (!book || (a.kind === 'log' && a.session && !sessionOf(a.session))) return <p>This is no longer there.</p>;
  return a.kind === 'book' ? <BookView book={book} open={open} done={done} /> : <LogForm key={JSON.stringify(a)} book={book} session={a.session} finish={a.finish} done={done} big />;
}

/** Logs a time of reading, or changes one. On the laptop's page it is small and stays open. */
export function LogForm({ book, session, finish: ending, big, done }: { book: Book; session?: string; finish?: boolean; big?: boolean; done?: () => void }) {
  const now = today(), saved = sessionOf(session);
  const [kind, setKind] = useState<'read' | 'listen'>(saved?.kind ?? (book.kind === 'audio' ? 'listen' : 'read'));
  const [day, setDay] = useState<Day>(saved?.day ?? now);
  const step = saved && walk(book, sessions()).find((s) => s.id === saved.id);
  const place = placeAt(book, sessions(), day, saved?.id);
  const from = step && day === saved.day ? step.from : place.page;
  const [page, setPage] = useState<string | null>(saved?.page !== undefined ? String(saved.page) : null);
  const [minutes, setMinutes] = useState(saved?.minutes ? String(saved.minutes) : '');
  const [note, setNote] = useState(saved?.note ?? '');
  const [finish, setFinish] = useState(!!ending);
  const [stars, setStars] = useState<number | undefined>(book.stars);
  const [other, setOther] = useState(!!saved);
  const [sure, setSure] = useState(false);

  const at = finish && page === null && book.pages ? book.pages : page === null ? from : num(page);
  const m = num(minutes), reading = kind === 'read';
  const pages = reading ? at - from : 0;
  const problem = !reading || page === null ? '' : book.pages && at > book.pages ? `This book has ${count(book.pages, 'page')}.` : at < from ? `You were already on page ${from}.` : '';
  const something = pages > 0 || m > 0;
  const ready = !problem && day <= now && (something || finish);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const other: Kind = reading ? 'audio' : 'book';
    void saveSession(
      something ? { ...saved, book: book.id, day, kind, page: reading && (pages > 0 || saved?.page !== undefined) ? at : undefined, minutes: m || undefined, note: note.trim() } : null,
      book.kind === other ? { ...book, kind: 'both' } : book,
      finish ? { day, stars } : undefined,
    );
    done?.();
  };
  const button = finish ? 'Finish this book' : saved ? 'Save' : pages > 0 ? `Save ${count(pages, 'page')}` : m ? `Save ${long(m)}` : 'Save';
  return (
    <form className={`log-form ${big ? 'big-log' : ''}`} onSubmit={submit}>
      <Segments label="How" options={[{ id: 'read', name: 'Read' }, { id: 'listen', name: 'Listened' }] as const} value={kind} onPick={setKind} />
      {big && !finish && (
        <div className="was"><Cover title={book.title} width={84} />
          {reading ? <div><small>You were on page</small><b>{from}</b><small>{book.pages ? `of ${book.pages}` : ''}</small></div> : <div><small>You listened to</small><b className="time-read">{long(place.minutes)}</b><small>{book.minutes ? `of ${long(book.minutes)}` : ''}</small></div>}
        </div>
      )}
      {finish && <div className="was"><Cover title={book.title} width={84} /><div><b className="time-read">Well done!</b><small>How was it?</small><Stars value={stars} onPick={setStars} /></div></div>}
      <div className={reading ? 'pair' : ''}>
        {reading && <div className="field"><small>Page now</small><Stepper label="Page now" value={page ?? String(at)} step={1} onChange={(v) => setPage(whole(v))} /></div>}
        <div className="field"><small>Minutes{reading ? ', if you like' : ''}</small><Stepper label="Minutes" value={minutes} step={5} whole onChange={setMinutes} /></div>
      </div>
      {problem && <p className="muted small" role="alert">{problem}</p>}
      {big && <div className="choices">{[10, 20, 30, 45, 60].map((n) => <button type="button" key={n} aria-pressed={m === n} onClick={() => setMinutes(m === n ? '' : String(n))}>{n === 60 ? '1 hour' : `${n} min`}</button>)}</div>}
      <textarea aria-label="Note" rows={2} maxLength={2000} placeholder="A note or quote, if you like" value={note} onChange={(e) => setNote(e.target.value)} />
      {other && <label>Day<input type="date" max={now} value={day} onChange={(e) => e.target.value && e.target.value <= now && setDay(e.target.value)} /></label>}
      <button className="primary save" disabled={!ready}>{button}</button>
      <div className="between">
        {!other && <button type="button" className="link" onClick={() => setOther(true)}>Another day</button>}
        {!saved && <button type="button" className="link" onClick={() => setFinish(!finish)}>{finish ? 'Not finished yet' : 'I finished this book'}</button>}
        {saved && <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeSession(saved.id); done?.(); }} text="its pages and minutes" />}
      </div>
    </form>
  );
}

function BookView({ book: b, open, done }: { book: Book; open: Open; done: () => void }) {
  const list = walk(b, sessions());
  return (
    <div className="log-form">
      <div className="was left"><Cover title={b.title} width={84} />
        <div className="grow">
          <small>{[b.author, KINDS.find((k) => k.id === b.kind)!.name].filter(Boolean).join(', ')}</small>
          {b.state === 'finished' ? <><Stars value={b.stars} onPick={(stars) => void saveBook({ ...b, stars })} />{b.finished && <small>Finished on {shortDay(b.finished)} {b.finished.slice(0, 4)}</small>}</> : b.state === 'want' ? <small>{howFar(b, placeAt(b, []))}</small> : <Progress book={b} />}
        </div>
      </div>
      {b.state === 'reading' && <div className="form-foot"><button className="primary grow" onClick={() => open({ kind: 'log', book: b.id })}>Log</button><button className="quiet" onClick={() => open({ kind: 'log', book: b.id, finish: true })}>I finished it</button></div>}
      {b.state === 'want' && <button className="primary save" onClick={() => { void saveBook({ ...b, state: 'reading' }); done(); }}>Start reading</button>}
      {list.length > 0 && <div><b>What you logged</b><Entries list={list} open={open} dated /></div>}
      <button className="link else" onClick={() => open({ kind: 'edit', id: b.id })}>Change or delete this book</button>
    </div>
  );
}

const text = (n?: number) => (n ? String(n) : '');
function Length({ label, value, onChange }: { label: string; value: { h: string; m: string }; onChange: (v: { h: string; m: string }) => void }) {
  return (
    <fieldset className="length"><legend>{label}</legend><div>
      <input aria-label={`${label}, hours`} inputMode="numeric" placeholder="0" value={value.h} onChange={(e) => onChange({ ...value, h: whole(e.target.value, 3) })} /><span>h</span>
      <input aria-label={`${label}, minutes`} inputMode="numeric" placeholder="0" value={value.m} onChange={(e) => onChange({ ...value, m: whole(e.target.value, 2) })} /><span>min</span>
    </div></fieldset>
  );
}
const split = (n?: number) => ({ h: n ? String(Math.floor(n / 60)) : '', m: n && n % 60 ? String(n % 60) : '' });
const join = (v: { h: string; m: string }) => num(v.h) * 60 + num(v.m) || undefined;

function BookForm({ id, state: first, open, done }: { id?: string; state?: State; open: Open; done: () => void }) {
  const b = bookOf(id), now = today();
  const [f, setF] = useState({ title: b?.title ?? '', author: b?.author ?? '', kind: b?.kind ?? ('book' as Kind), state: b?.state ?? first ?? ('reading' as State), pages: text(b?.pages), startPage: text(b?.startPage), finished: b?.finished ?? now });
  const [length, setLength] = useState(split(b?.minutes));
  const [heard, setHeard] = useState(split(b?.startMinutes));
  const [stars, setStars] = useState(b?.stars);
  const [sure, setSure] = useState(false);
  const name = f.title.trim().replace(/\s+/g, ' ');
  const paper = f.kind !== 'audio', audio = f.kind !== 'book', begun = f.state === 'reading';
  const pages = num(f.pages) || undefined, minutes = join(length), startPage = num(f.startPage) || undefined, startMinutes = join(heard);
  const beyond = begun && ((paper && !!pages && !!startPage && startPage > pages) || (audio && !!minutes && !!startMinutes && startMinutes > minutes));
  const ready = !!name && !beyond && f.finished <= now;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const begin = begun || !!b;
    const saved = saveBook({ ...b, title: name, author: f.author.trim(), kind: f.kind, state: f.state, pages: paper ? pages : undefined, minutes: audio ? minutes : undefined, startPage: paper && begin ? startPage : undefined, startMinutes: audio && begin ? startMinutes : undefined, finished: f.state === 'finished' ? f.finished : undefined, stars: f.state === 'finished' ? stars : undefined });
    if (b) open({ kind: 'book', id: saved });
    else done();
  };
  return (
    <form className="log-form" onSubmit={submit}>
      <label>Title<input autoFocus={!b} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label>Author, if you like<input maxLength={80} value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} /></label>
      <Segments label="Kind of book" options={KINDS} value={f.kind} onPick={(kind) => setF({ ...f, kind })} />
      <Segments label="Where is it on your shelf?" options={STATES} value={f.state} onPick={(state) => setF({ ...f, state })} />
      {paper && <div className="pair"><label>Pages<input inputMode="numeric" placeholder="Optional" value={f.pages} onChange={(e) => setF({ ...f, pages: whole(e.target.value) })} /></label>{begun && <label>{b ? 'Started from page' : 'You are on page'}<input inputMode="numeric" placeholder="0" value={f.startPage} onChange={(e) => setF({ ...f, startPage: whole(e.target.value) })} /></label>}</div>}
      {audio && <div className="pair"><Length label="Length" value={length} onChange={setLength} />{begun && <Length label="Already listened" value={heard} onChange={setHeard} />}</div>}
      {beyond && <p className="muted small" role="alert">You can't be further than the end of the book.</p>}
      {f.state === 'finished' ? <div className="pair"><label>Finished on<input type="date" max={now} value={f.finished} onChange={(e) => e.target.value && setF({ ...f, finished: e.target.value })} /></label><fieldset><legend>Stars</legend><Stars value={stars} onPick={setStars} /></fieldset></div> : <small>The length is optional. With it, you see how far you are and when you'll finish.</small>}
      <button className="primary save" disabled={!ready}>{b ? 'Save' : 'Add book'}</button>
      {b && <div className="form-foot"><Remove sure={sure} ask={() => setSure(true)} go={() => { void removeBook(b.id); done(); }} text="everything logged for it" /></div>}
    </form>
  );
}
