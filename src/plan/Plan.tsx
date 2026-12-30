import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { addDays, longDay, shortDay, toDate, weekday, WEEKDAYS, type Day } from '../core/dates';
import { settings } from '../core/settings';
import { startFocus } from '../modules/deepwork/Timer';
import { long } from '../modules/deepwork/Screen';
import { timer } from '../modules/deepwork/data';
import { Dialog, Panel } from '../ui/parts';
import { blocks, changeOnce, removeBlock, saveBlock, skip } from './data';
import { at, clashes, clock, endOf, focusLength, on, startOf, type Block } from './logic';
import './plan.css';

const FROM = 360, TO = 1440;
/** What the planner opens with: the list, or a block to add or change. */
type Open = { day: Day; edit?: Block | { from: number } };

function useMinute() {
  const get = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  const [minute, set] = useState(get);
  useEffect(() => { const id = setInterval(() => set(get()), 15_000); return () => clearInterval(id); }, []);
  return minute;
}

/** Today as a line, with what is on now. */
export function DayLine({ now, first }: { now: Day; first?: 'plan' | 'block' }) {
  const minute = useMinute();
  const soon = () => ({ from: Math.min(1380, Math.ceil(minute / 15) * 15) });
  const [open, setOpen] = useState<Open | null>(() => (first ? { day: now, edit: first === 'block' ? soon() : undefined } : null));
  const list = on(blocks(), now), { current: c, left, next, until } = at(list, minute);
  const place = (m: number) => `${(Math.max(0, Math.min(TO, m) - FROM) / (TO - FROM)) * 100}%`;
  const length = c?.focus ? Math.min(90, focusLength(c, minute)) : 50;
  const add = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    setOpen({ day: now, edit: { from: Math.min(1425, FROM + Math.floor((((e.clientX - r.left) / r.width) * (TO - FROM)) / 15) * 15) } });
  };
  return (
    <Panel className="day-line">
      <div className="row wrap">
        <div className="grow">
          <small>{c ? `Now, until ${clock(endOf(c))}` : next ? `Free until ${clock(startOf(next))}` : list.length ? 'Nothing more planned today' : 'Your day'}</small>
          <h2>{c ? `${c.name}, ${long(left)} left` : next ? `Next: ${next.name} in ${long(until)}` : list.length ? 'The rest of the day is free' : 'Nothing planned yet'}</h2>
        </div>
        <button className="quiet" onClick={() => setOpen({ day: now })}>Plan day</button>
        {!timer() && settings.moduleOn('deepwork') && <button className="primary" onClick={() => void startFocus(length, c?.focus ? c.name : '')}>{c?.focus ? `Focus for ${length} min` : 'Start focus'}</button>}
      </div>
      <div className="line-day" onClick={add}>
        {list.filter((b) => endOf(b) > FROM).map((b) => (
          <button key={b.id} className={b === c ? 'cur' : endOf(b) <= minute ? 'gone' : ''} title={`${b.name}, ${clock(startOf(b))} to ${clock(endOf(b))}`} style={{ left: place(startOf(b)), width: `calc(${place(endOf(b))} - ${place(startOf(b))})` }} onClick={() => setOpen({ day: now, edit: b })}>{b.name}</button>
        ))}
        {minute >= FROM && <u style={{ left: place(minute) }} />}
      </div>
      <div className="line-hours"><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
      {open && <Planner now={now} first={open} close={() => setOpen(null)} />}
    </Panel>
  );
}

function Planner({ now, first, close }: { now: Day; first: Open; close: () => void }) {
  const [{ day, edit }, setOpen] = useState(first);
  const [undo, setUndo] = useState<{ text: string; go: () => void } | null>(null);
  const list = on(blocks(), day);
  const back = (gone?: { text: string; go: () => void }) => { setUndo(gone ?? null); setOpen({ day }); };
  if (edit) return <Dialog key="edit" title={'id' in edit ? 'Change block' : 'New block'} onClose={close}><BlockForm day={day} block={'id' in edit ? edit : undefined} from={'id' in edit ? startOf(edit) : edit.from} back={back} /></Dialog>;
  const end = list.length ? Math.min(1380, Math.max(...list.map(endOf))) : 540;
  return (
    <Dialog key="list" title={longDay(day)} onClose={close}>
      <div className="plan-days" role="group" aria-label="Day">
        {Array.from({ length: 7 }, (_, i) => addDays(now, i)).map((d) => <button key={d} aria-pressed={d === day} aria-label={longDay(d)} onClick={() => { setUndo(null); setOpen({ day: d }); }}>{WEEKDAYS[weekday(d) - 1]}<b>{toDate(d).getDate()}</b></button>)}
      </div>
      <div>
        {!list.length && <p className="muted">Nothing planned for this day.</p>}
        {list.map((b) => <button key={b.id} className="plan-row" onClick={() => setOpen({ day, edit: b })}><span>{clock(startOf(b))} to {clock(endOf(b))}</span><b className="grow">{b.name}</b><small>{[b.focus && 'Focus', b.days && 'Weekly'].filter(Boolean).join(', ')}</small></button>)}
      </div>
      {undo && <div className="undo" role="status"><span className="grow">{undo.text}</span><button className="link" onClick={() => { undo.go(); setUndo(null); }}>Undo</button></div>}
      <div className="form-foot"><button className="primary" onClick={() => setOpen({ day, edit: { from: end } })}>Add a block</button><button className="quiet" onClick={close}>Done</button></div>
    </Dialog>
  );
}

const toMinute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const WORKDAYS = [1, 2, 3, 4, 5], ALL = [1, 2, 3, 4, 5, 6, 7];

function BlockForm({ day, block: b, from: begin, back }: { day: Day; block?: Block; from: number; back: (undo?: { text: string; go: () => void }) => void }) {
  const [name, setName] = useState(b?.name ?? '');
  const [from, setFrom] = useState(clock(begin));
  const [to, setTo] = useState(clock(Math.min(1440, begin + (b?.minutes ?? 60))));
  const [focus, setFocus] = useState(!!b?.focus);
  const [days, setDays] = useState<number[]>(b?.days ?? []);
  const [tried, setTried] = useState(false);
  const start = toMinute(from || '00:00'), end = toMinute(to || '00:00') || 1440, minutes = end - start;
  const problem = !name.trim() ? 'Give it a name.' : !from || !to ? 'Fill in both times.' : minutes <= 0 ? 'It has to end after it starts, on the same day.' : '';
  const others = problem ? [] : clashes(on(blocks(), day), { id: b?.id ?? '', name, from, minutes });
  const basics = { name: name.trim(), from, minutes, focus: focus || undefined };
  const move = (v: string) => {
    if (v && from && to && minutes > 0) setTo(clock(Math.min(1440, toMinute(v) + minutes)));
    setFrom(v);
  };
  const save = (once: boolean) => {
    setTried(true);
    if (problem) return;
    if (once && b) void changeOnce(b, day, basics);
    else void saveBlock(days.length ? { id: b?.id, ...basics, days, not: b?.days ? b.not : undefined } : { id: b?.id, ...basics, day: b?.day ?? day });
    back();
  };
  const remove = (all: boolean) => {
    void (all ? removeBlock(b!.id) : skip(b!, day));
    back({ text: `${b!.name} deleted${b!.days ? (all ? ' from every week' : ` on ${shortDay(day)}`) : ''}.`, go: () => void saveBlock(b!) });
  };
  const same = (l: number[]) => l.length === days.length && l.every((d) => days.includes(d));
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(false); }}>
      <label>What is it?<input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="two-times"><label>From<input type="time" step={300} value={from} onChange={(e) => move(e.target.value)} /></label><label>To<input type="time" step={300} value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
      <label className="check-line"><input type="checkbox" checked={focus} onChange={(e) => setFocus(e.target.checked)} />Focus block, so its button starts the timer</label>
      <fieldset><legend>{days.length ? 'Every week on' : `Once, on ${longDay(b?.day ?? day)}`}</legend>
        <div className="plan-days">{WEEKDAYS.map((w, i) => <button type="button" key={w} aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((d) => d !== i + 1) : [...days, i + 1].sort())}>{w}</button>)}</div>
        <div className="choices"><button type="button" aria-pressed={same(WORKDAYS)} onClick={() => setDays(WORKDAYS)}>Weekdays</button><button type="button" aria-pressed={same(ALL)} onClick={() => setDays(ALL)}>Every day</button><button type="button" aria-pressed={!days.length} onClick={() => setDays([])}>Just once</button></div>
      </fieldset>
      {tried && problem ? <p className="warm" role="alert">{problem}</p> : others.length > 0 && <p className="muted small" role="status">Overlaps with {others.map((o) => o.name).join(' and ')}. That's allowed.</p>}
      <div className="form-foot">
        <button className="primary">{b?.days && days.length ? 'Save every week' : 'Save'}</button>
        {b?.days && <button type="button" className="quiet" onClick={() => save(true)}>Save this day only</button>}
        <button type="button" className="quiet" onClick={() => back()}>Cancel</button>
        {b && (b.days ? <><button type="button" className="link" onClick={() => remove(false)}>Delete this day only</button><button type="button" className="link" onClick={() => remove(true)}>Delete every week</button></> : <button type="button" className="link" onClick={() => remove(true)}>Delete</button>)}
      </div>
    </form>
  );
}
