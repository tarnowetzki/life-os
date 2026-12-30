import { useState, type FormEvent } from 'react';
import { shortDay, today, WEEKDAYS, type Day } from '../../core/dates';
import { num, Segments, Stepper, Switch } from '../../ui/parts';
import { books, goals, log, onToday, saveGoal, saveTarget, sessions, setOnToday, targetIn } from './data';
import { allOf, amounts, bars, calendar, count, coverOf, doneBy, finishedIn, goalOn, goalText, howFar, letterOf, long, perHour, placeAt, scale, share, STATES, type Book, type Range, type State, type Step } from './logic';
import './reading.css';

/** What to open: logging a book or changing an entry, a book itself, or its details to fill in. */
export type Asked =
  | { kind: 'log'; book: string; session?: string; finish?: boolean }
  | { kind: 'book'; id: string }
  | { kind: 'edit'; id?: string; state?: State };
export type Open = (a: Asked) => void;

export const BLUE = '#6fd6ff', PURPLE = '#c3a2ff', ORANGE = '#ffc06a';
export const whole = (text: string, most = 5) => text.replace(/\D/g, '').slice(0, most);

export const Cover = ({ title, width }: { title: string; width: number }) => (
  <span className="cover" aria-hidden="true" style={{ width, height: width * 1.45, backgroundColor: coverOf(title), fontSize: width * 0.42 }}>{letterOf(title)}</span>
);

export function Stars({ value, onPick }: { value?: number; onPick?: (n: number | undefined) => void }) {
  if (!onPick) return value ? <span className="stars" role="img" aria-label={count(value, 'star')}>{'★'.repeat(value)}<i>{'★'.repeat(5 - value)}</i></span> : <span className="stars" />;
  return (
    <div className="stars big" role="group" aria-label="Stars">
      {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-label={count(n, 'star')} aria-pressed={value === n} className={n <= (value ?? 0) ? 'lit' : ''} onClick={() => onPick(value === n ? undefined : n)}>★</button>)}
    </div>
  );
}

export function Progress({ book }: { book: Book }) {
  const place = placeAt(book, sessions()), day = doneBy(book, sessions(), today());
  return (
    <>
      {place.part !== undefined && <i className="read-bar"><u style={{ width: `${place.part * 100}%` }} /></i>}
      <span className="between"><small>{howFar(book, place)}</small>{day && <small>Done by {shortDay(day)}</small>}</span>
    </>
  );
}

/** The books being read, each with a button to log. */
export function Now({ open, button }: { open: Open; button?: boolean }) {
  const list = books().filter((b) => b.state === 'reading').sort((a, b) => (last(b) ?? '').localeCompare(last(a) ?? '') || b.at - a.at);
  return (
    <div className="now-reading">
      {!list.length && <p className="muted">{books().length ? 'No book started at the moment.' : 'Add the book you are reading, and log from there.'}</p>}
      {list.map((b) => (
        <div key={b.id} className="book-row">
          <button className="grow" onClick={() => open({ kind: 'book', id: b.id })}>
            <Cover title={b.title} width={46} />
            <span className="grow"><b>{b.title}</b><small>{b.author || (b.kind === 'audio' ? 'Audiobook' : '')}</small><Progress book={b} /></span>
          </button>
          {button && <button className="go" aria-label={`Log ${b.title}`} onClick={() => open({ kind: 'log', book: b.id })}>Log</button>}
        </div>
      ))}
    </div>
  );
}
const last = (b: Book) => sessions().filter((s) => s.book === b.id).map((s) => s.day).sort().at(-1);

export function Grid({ list, open }: { list: Book[]; open: Open }) {
  return (
    <div className="shelf">
      {list.map((b) => <button key={b.id} onClick={() => open({ kind: 'book', id: b.id })}><Cover title={b.title} width={74} /><b>{b.title}</b>{b.state === 'finished' ? <Stars value={b.stars} /> : <small>{b.author}</small>}</button>)}
    </div>
  );
}

/** All books, finished ones by year. */
export function Shelf({ state, pick, open }: { state: State; pick: (s: State) => void; open: Open }) {
  const list = books().filter((b) => b.state === state).sort((a, b) => b.at - a.at);
  const years = [...new Set(books().flatMap((b) => (b.state === 'finished' && b.finished ? b.finished.slice(0, 4) : [])))].sort().reverse();
  return (
    <>
      <div className="stretch"><Segments label="Which books" options={STATES} value={state} onPick={pick} /></div>
      {!list.length && <p className="muted">{{ reading: 'No book started at the moment.', want: 'Keep books here that you want to read later.', finished: 'Finished books end up here.' }[state]}</p>}
      {state === 'finished' ? years.map((y) => {
        const a = amounts(log(), (d) => d.startsWith(y)), done = finishedIn(books(), y);
        return <section key={y} className="shelf-year"><div className="between"><b>{y}</b><small>{[count(done.length, 'book'), a.pages && count(a.pages, 'page'), a.listened >= 60 && `${count(Math.round(a.listened / 60), 'hour')} listened`].filter(Boolean).join(', ')}</small></div><Grid list={done} open={open} /></section>;
      }) : <Grid list={list} open={open} />}
      <button className="link else" onClick={() => open({ kind: 'edit', state })}>+ Add a book</button>
    </>
  );
}

const RANGES: { id: Range; name: string }[] = [{ id: 'weeks', name: '2 weeks' }, { id: 'month', name: 'Month' }, { id: 'year', name: 'Year' }];
export const Ranges = ({ value, onPick }: { value: Range; onPick: (r: Range) => void }) => <Segments label="Period" options={RANGES} value={value} onPick={onPick} />;

/** Minutes read and listened, with the ones guessed from pages in a softer colour. */
export function Chart({ now, range, width: W, height: H }: { now: Day; range: Range; width: number; height: number }) {
  const [over, setOver] = useState<number | null>(null);
  const all = log(), list = bars(all, now, range), hour = perHour(all);
  const { max, lines } = scale(Math.max(...list.map(allOf)));
  const L = 42, B = H - 26, slot = (W - L) / list.length, bar = Math.min(24, slot * 0.6);
  const at = (n: number) => B - (n / max) * (B - 10);
  const words = (b: (typeof list)[number]) => (allOf(b) || b.pages ? [b.pages && count(b.pages, 'page'), b.read && `${long(b.read)} read`, b.guessed && `about ${long(b.guessed)} guessed from pages`, b.listened && `${long(b.listened)} listened`].filter(Boolean).join(', ') : 'nothing logged');
  const total = list.reduce((t, b) => ({ all: t.all + allOf(b), pages: t.pages + b.pages, guessed: t.guessed + b.guessed }), { all: 0, pages: 0, guessed: 0 });
  return (
    <>
      <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={list.filter((b) => allOf(b)).map((b) => `${b.name}: ${words(b)}`).join('. ')}>
        {lines.map((n) => <g key={n}><line className="gridline" x1={L} x2={W} y1={at(n)} y2={at(n)} /><text x="0" y={at(n) + 4}>{max >= 240 ? `${n / 60} h` : n}</text></g>)}
        {list.map((b, i) => {
          const x = L + i * slot, w = (slot - bar) / 2;
          let sum = 0;
          return (
            <g key={b.key} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} onClick={() => setOver(i)}>
              <rect x={x} y="0" width={slot} height={H} fill={over === i ? '#ffffff0c' : 'transparent'} />
              {([['read', b.read, BLUE], ['guessed', b.guessed, '#3b87a6'], ['listened', b.listened, PURPLE]] as const).map(([k, n, colour]) => {
                if (!n) return null;
                const y = at((sum += n)), h = (n / max) * (B - 10);
                return <rect key={k} x={x + w} y={y} width={bar} height={Math.max(1, h - 1)} rx={Math.min(4, h / 2)} fill={colour} />;
              })}
              {b.label && <text x={i === list.length - 1 && b.day ? W : x + slot / 2} y={H - 5} textAnchor={i === list.length - 1 && b.day ? 'end' : 'middle'}>{range === 'year' && slot < 40 ? b.label[0] : b.label}</text>}
            </g>
          );
        })}
      </svg>
      <small className="chart-words">{over !== null && list[over] ? <><b>{list[over].name}:</b> {words(list[over])}.</> : <><b style={{ color: BLUE }}>Blue</b> is reading and <b style={{ color: PURPLE }}>purple</b> is listening, in {max >= 240 ? 'hours' : 'minutes'}.{total.guessed > 0 && ' Dark blue is guessed from your pages.'}{total.all > 0 && ` Together ${long(total.all)}${total.pages ? ` and ${count(total.pages, 'page')}` : ''}.`}{hour && ` You usually read ${count(hour, 'page')} an hour.`}</>}</small>
    </>
  );
}

const SHADES = ['', '#265a75', '#47a3c6', BLUE];
/** Five weeks, and what was read on the day that is picked. */
export function Consistency({ now, open }: { now: Day; open: Open }) {
  const [picked, setPicked] = useState(now);
  const all = log(), days = calendar(now);
  const level = (d: Day) => { const s = share(all, goals(), d); return s >= 2 ? 3 : s >= 1 ? 2 : all.steps.some((x) => x.day === d) ? 1 : 0; };
  const past = days.filter((d) => d <= now), hit = past.filter((d) => level(d) > 1).length;
  const list = all.steps.filter((s) => s.day === picked);
  return (
    <>
      <div className="calendar">
        {WEEKDAYS.map((d, i) => <small key={i}>{d[0]}</small>)}
        {days.map((d) => {
          const l = level(d);
          return <button key={d} disabled={d > now} className={d === picked ? 'now' : ''} aria-pressed={d === picked} aria-label={`${shortDay(d)}, ${['nothing logged', 'below your goal', 'goal reached', 'twice your goal'][l]}`} style={l ? { background: SHADES[l], boxShadow: d === picked ? undefined : 'none', color: l < 2 ? 'var(--text)' : 'var(--ink)' } : undefined} onClick={() => setPicked(d)}>{Number(d.slice(8))}</button>;
        })}
      </div>
      <small>The two brighter blues reached your goal, on {hit} of the last {count(past.length, 'day')}.</small>
      <div><b>{picked === now ? 'Today' : shortDay(picked)}</b><Entries list={list} open={open} /></div>
    </>
  );
}

export const inWords = (s: Step) => [s.pages > 0 && count(s.pages, 'page'), s.minutes && `${long(s.minutes)}${s.kind === 'listen' ? ' listened' : ''}`].filter(Boolean).join(', ') || (s.page !== undefined ? `Page ${s.page}` : '');
export function Entries({ list, open, dated }: { list: Step[]; open: Open; dated?: boolean }) {
  if (!list.length) return <p className="muted small">Nothing logged.</p>;
  return (
    <div className={`day-list ${dated ? 'dated' : ''}`}>
      {[...list].reverse().map((s) => <button key={s.id} onClick={() => open({ kind: 'log', book: s.book, session: s.id })}>{dated && <span>{shortDay(s.day)}</span>}<b className="grow">{dated ? inWords(s) : books().find((b) => b.id === s.book)?.title}{s.note && <small>{s.note}</small>}</b>{!dated && <em>{inWords(s)}</em>}</button>)}
    </div>
  );
}

export function YearPart({ now }: { now: Day }) {
  const y = now.slice(0, 4), aim = targetIn(y), done = finishedIn(books(), y).length;
  const [text, setText] = useState<string | null>(null);
  if (text !== null) {
    const n = num(text);
    return (
      <form className="read-goal" onSubmit={(e) => { e.preventDefault(); if (n) { void saveTarget(y, n); setText(null); } }}>
        <div className="field"><small>Books in {y}</small><Stepper label={`Books in ${y}`} value={text} step={1} whole onChange={(v) => setText(whole(v, 3))} /></div>
        <div className="form-foot"><button className="primary" disabled={!n}>Save</button><button type="button" className="quiet" onClick={() => setText(null)}>Cancel</button></div>
      </form>
    );
  }
  return (
    <div className="read-goal">
      <div className="between"><b>{aim ? `${done} of ${count(aim, 'book')} this year` : `${count(done, 'book')} this year`}</b><button className="link" onClick={() => setText(String(aim ?? 12))}>{aim ? 'Change' : 'Set a goal'}</button></div>
      {aim && <i className="read-bar thick"><u style={{ width: `${Math.min(100, (done / aim) * 100)}%`, background: 'var(--accent)' }} /></i>}
      {aim && <small>{done >= aim ? 'You reached your goal for this year.' : `${count(aim - done, 'book')} to go.`}</small>}
    </div>
  );
}

export function GoalPart({ now }: { now: Day }) {
  const goal = goalOn(goals(), now);
  const [f, setF] = useState<{ minutes: string; pages: string } | null>(null);
  const a = amounts(log(), (d) => d === now);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!f || !(num(f.minutes) || num(f.pages))) return;
    void saveGoal(num(f.minutes), num(f.pages));
    setF(null);
  };
  if (f) {
    return (
      <form className="read-goal" onSubmit={submit}>
        <div className="pair">
          <div className="field"><small>Minutes a day</small><Stepper label="Minutes a day" value={f.minutes} step={5} whole onChange={(minutes) => setF({ ...f, minutes })} /></div>
          <div className="field"><small>Pages a day</small><Stepper label="Pages a day" value={f.pages} step={5} whole onChange={(pages) => setF({ ...f, pages })} /></div>
        </div>
        <small>Reaching either one is enough. Set one to 0 to leave it out. Earlier days keep the goal they had.</small>
        <div className="form-foot"><button className="primary" disabled={!num(f.minutes) && !num(f.pages)}>Save</button><button type="button" className="quiet" onClick={() => setF(null)}>Cancel</button></div>
      </form>
    );
  }
  return (
    <div className="read-goal">
      <div className="between"><b>{goalText(goal)} a day</b><button className="link" onClick={() => setF({ minutes: String(goal.minutes), pages: String(goal.pages) })}>Change</button></div>
      <small>{share(log(), goals(), now) >= 1 ? 'Reached today.' : `Today: ${long(a.read + a.listened)} and ${count(a.pages, 'page')}.`}</small>
      <div className="between"><span><b>Show on Today</b><small>As something to do each day</small></span><Switch on={onToday()} label="Show on Today" onChange={(on) => void setOnToday(on)} /></div>
    </div>
  );
}
