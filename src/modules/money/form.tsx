import { useEffect, useRef, useState, type FormEvent } from 'react';
import { shortDay, today, type Day } from '../../core/dates';
import { Remove, Segments, Switch } from '../../ui/parts';
import { addCategory, categories, categoryName, dayIn, draft, entries, entryOf, removeCategory, removeEntry, renameCategory, repeatOf, saveEntry, skip, stop } from './data';
import { cents, euro, inMonth, lastDay, longMonth, monthOf, SIDES, sum, typed, type Month, type Side } from './logic';
import { Loop, money, type Asked, type Open } from './parts';

export function title(a: Asked): string {
  if (a.kind === 'category') return a.id ? 'Change category' : 'New category';
  return categoryName(a.kind === 'add' ? a.category : (a.kind === 'entry' ? entryOf(a.id) : repeatOf(a.id))?.category ?? '');
}
export const subtitle = (a: Asked): string => (a.kind === 'category' ? SIDES[a.side].name : longMonth(a.kind === 'entry' ? monthOf(entryOf(a.id)?.day ?? today()) : a.month));

interface Props {
  asked: Asked;
  /** Shows number keys on the page instead of the phone's keyboard. */
  keys?: boolean;
  open: Open;
  done: () => void;
}
export function MoneyForm({ asked: a, ...p }: Props) {
  if (a.kind === 'category') return <CategoryForm side={a.side} id={a.id} done={p.done} />;
  // Deleted on another device while it was open here.
  if ((a.kind === 'entry' && !entryOf(a.id)) || (a.kind === 'repeat' && !repeatOf(a.id))) return <p>This amount is no longer there.</p>;
  return <AmountForm key={JSON.stringify(a)} asked={a} {...p} />;
}

function AmountForm({ asked: a, keys, open, done }: Props & { asked: Exclude<Asked, { kind: 'category' }> }) {
  const saved = a.kind === 'entry' ? entryOf(a.id)! : a.kind === 'repeat' ? draft(repeatOf(a.id)!, a.month) : undefined;
  const id = a.kind === 'add' ? a.category : saved!.category;
  const month: Month = a.kind === 'entry' ? monthOf(saved!.day) : a.month;
  const category = categories().find((c) => c.id === id);
  const side: Side = category?.side ?? saved?.side ?? 'out';
  const rule = repeatOf(saved?.repeat);
  const repeating = !!rule && (!rule.until || rule.until > month);

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // After the dialog around it has opened, which moves the focus itself.
    const timer = setTimeout(() => !keys && input.current?.focus());
    return () => clearTimeout(timer);
  }, [keys]);
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [text, setText] = useState(saved ? typed(saved.cents) : '');
  const [fresh, setFresh] = useState(!!saved);
  const [note, setNote] = useState(saved?.note ?? '');
  const [day, setDay] = useState<Day>(saved?.day ?? dayIn(month));
  const [every, setEvery] = useState(repeating);
  const [onward, setOnward] = useState(false);
  const [sure, setSure] = useState(false);

  const list = inMonth(entries(), month).filter((e) => e.category === id).sort((x, y) => y.day.localeCompare(x.day) || y.at - x.at);
  const before = sum(list.filter((e) => e.id !== saved?.id));
  const sign = saved && saved.cents < 0 ? -1 : 1;
  const n = cents(text), set = !saved && mode === 'set';
  const amount = n === null ? null : set ? n - before : n * sign;
  const from = `${month}-01`, to = month === monthOf(today()) ? today() : lastDay(month);
  const ready = !!amount && day >= from && day <= to;
  const changed = repeating && every && (amount !== rule!.cents || note.trim() !== rule!.note);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void saveEntry({ ...saved, day, side, category: id, cents: amount, note: note.trim(), ...(set ? { total: true } : {}) }, every && !set, changed && onward);
    done();
  };
  const write = (v: string) => { setFresh(false); setText(v.replace(/[^0-9.,]/g, '').slice(0, 13)); };
  const key = (k: string) => {
    const now = fresh ? '' : text;
    if (k === '⌫') return write(now.slice(0, -1));
    if (k === '.' ? now.includes('.') : /\.\d\d$/.test(now)) return;
    write(k === '.' && !now ? '0.' : now === '0' && k !== '.' ? k : now + k);
  };
  return (
    <form className="amount-form" onSubmit={submit}>
      {!saved && <Segments label="What to do" options={[{ id: 'add', name: 'Add to it' }, { id: 'set', name: 'Set the total' }] as const} value={mode} onPick={setMode} />}
      <div className="amount-big">
        <small>{saved ? (a.kind === 'repeat' ? 'Every month' : before ? `${money(before)} besides this` : 'This amount') : `${money(before)} so far`}</small>
        <label><span aria-hidden="true">{sign < 0 ? '−€' : '€'}</span><input aria-label="Amount in euro" inputMode={keys ? 'none' : 'decimal'} ref={input} placeholder="0" value={text} size={Math.max(1, text.length)} onFocus={(e) => !keys && e.target.select()} onChange={(e) => write(e.target.value)} /></label>
        <small>{text && n === null ? 'That is not an amount.' : set ? 'is the whole month' : amount ? `makes ${money(before + amount)} this month` : 'Type an amount'}</small>
      </div>
      {keys && <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => <button type="button" key={k} aria-label={k === '⌫' ? 'Delete a number' : k === '.' ? 'Point' : k} onClick={() => key(k)}>{k}</button>)}</div>}
      <div className="note-day">
        <input aria-label="Note" maxLength={60} placeholder="A note, if you like" value={note} onChange={(e) => setNote(e.target.value)} />
        <input type="date" aria-label="Day" min={from} max={to} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </div>
      {!set && sign > 0 && (
        <div className="every"><span className="grow"><b>Same every month</b><small>{every ? 'It comes back each month for you to confirm.' : repeating ? 'It stops after this month.' : 'For things like rent, wage or a subscription'}</small></span><Switch on={every} label="Same every month" onChange={setEvery} /></div>
      )}
      {changed && <Segments label="When does the change count?" options={[{ id: 0, name: 'Only this month' }, { id: 1, name: 'From now on' }] as const} value={onward ? 1 : 0} onPick={(v) => setOnward(v === 1)} />}
      <button className="primary save" disabled={!ready}>{a.kind === 'repeat' ? `Confirm ${amount ? euro(amount) : ''}` : saved ? 'Save' : set ? (n === null ? 'Set the total' : `Set to ${euro(n)}`) : `Add ${amount ? euro(amount) : ''}`}</button>
      {a.kind === 'repeat' && (
        <div className="form-foot">
          <button type="button" className="quiet" onClick={() => { void skip(rule!, month); done(); }}>Not this month</button>
          <button type="button" className="quiet" onClick={() => { void stop(rule!, month); done(); }}>Stop repeating</button>
        </div>
      )}
      {a.kind === 'entry' && <div className="form-foot"><Remove sure={sure} ask={() => setSure(true)} go={() => { void removeEntry(a.id); done(); }} text="take it off the month" /></div>}
      {!saved && (
        <>
          {list.length > 0 && <div className="day-list dated">{list.map((e) => <button type="button" key={e.id} onClick={() => open({ kind: 'entry', id: e.id })}><span>{shortDay(e.day)}</span><b className="grow">{e.note || (e.total ? 'Total changed' : categoryName(e.category))} {e.repeat && <Loop />}</b><em>{money(e.cents)}</em></button>)}</div>}
          {category && !category.gone && <button type="button" className="link else" onClick={() => open({ kind: 'category', side, id })}>Rename or remove {category.name}</button>}
        </>
      )}
    </form>
  );
}

function CategoryForm({ side, id, done }: { side: Side; id?: string; done: () => void }) {
  const c = categories().find((x) => x.id === id);
  const [name, setName] = useState(c?.name ?? '');
  const [sure, setSure] = useState(false);
  const clean = name.trim().replace(/\s+/g, ' ');
  const taken = categories().some((x) => x.side === side && !x.gone && x.id !== id && x.name.toLowerCase() === clean.toLowerCase());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || taken) return;
    if (!c) addCategory(side, clean);
    else if (clean !== c.name) void renameCategory(c, clean);
    done();
  };
  return (
    <form className="amount-form" onSubmit={submit}>
      <label>Name<input autoFocus maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
      {taken && <p className="muted small">There is already a category with this name.</p>}
      <div className="form-foot">
        <button className="primary" disabled={!clean || taken}>{c ? 'Save' : 'Add category'}</button>
        {c && (sure ? <button type="button" className="danger" onClick={() => { void removeCategory(c); done(); }}>Remove {c.name}</button> : <button type="button" className="quiet" onClick={() => setSure(true)}>Remove</button>)}
      </div>
      {sure && <p className="muted small">Months where you used it keep their amounts. Payments or income that repeat in it stop.</p>}
    </form>
  );
}
