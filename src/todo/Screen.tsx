import { useState, type FormEvent } from 'react';
import { addDays, shortDay, toDate, weekStart, type Day } from '../core/dates';
import { newId, useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { Bar, Dialog, Panel, Remove, Tick } from '../ui/parts';
import * as data from './data';
import type { Draft, List } from './data';
import { DAY_LIMIT, dayWord, finished, finishedThisWeek, groups, noteFor, xpOn, type Every, type Step, type Task } from './logic';

type Open = { kind: 'task'; task: Task } | { kind: 'list'; list?: List } | { kind: 'finished' } | null;
type Change = (more: Partial<Draft>) => void;

const EVERY: Every[] = ['day', 'week', 'month', 'year'];
const dateText = (day: Day, now: Day) =>
  day === now || day === addDays(now, 1)
    ? dayWord(day, now)
    : toDate(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) === now.slice(0, 4) || day < addDays(now, 300) ? {} : { year: 'numeric' }) });

export function Screen() {
  useStore();
  const now = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const lists = data.lists();
  const list = lists.find((l) => l.id === picked);
  const all = data.tasks();
  const inList = (id: string) => all.filter((t) => data.listOf(t, lists).id === id);
  const shown = list ? inList(list.id) : all;
  const g = groups(shown, now);
  const past = finished(all);
  const count = (tasks: Task[]) => tasks.filter((t) => !t.done).length;
  const rows = (tasks: Task[], steps = false) =>
    tasks.map((t) => <Row key={t.id} task={t} lists={lists} now={now} steps={steps} edit={() => setOpen({ kind: 'task', task: t })} />);

  return (
    <div className="columns">
      <Panel className="wide">
        <QuickAdd key={list?.id ?? ''} lists={lists} list={list?.id} now={now} />
        <Section title="Today" side={g.today.length > 0 && `${g.today.filter((t) => t.done).length} of ${g.today.length} done`}>
          {g.today.length ? rows(g.today, true) : <p className="empty">Nothing due today.</p>}
        </Section>
        {g.later.length > 0 && <Section title="Coming up">{rows(g.later)}</Section>}
        {g.undated.length > 0 && <Section title="No date">{rows(g.undated)}</Section>}
      </Panel>

      <div className="stack">
        <Panel title="Lists">
          <div>
            <ListButton name="All" colour="#f1f6ff" count={count(all)} on={!list} pick={() => setPicked(null)} />
            {lists.map((l) => <ListButton key={l.id} name={l.name} colour={l.colour} count={count(inList(l.id))} on={list?.id === l.id} pick={() => setPicked(l.id)} />)}
          </div>
          <div className="panel-foot">
            <button className="quiet" onClick={() => setOpen({ kind: 'list' })}>New list</button>
            {list && <button className="link" onClick={() => setOpen({ kind: 'list', list })}>Edit {list.name}</button>}
          </div>
        </Panel>
        <Panel className="grow" title="Finished" side={`${finishedThisWeek(all, now)} this week`}>
          <div className="row"><span>{xpOn(all, now)} of {DAY_LIMIT} XP today</span><Bar percent={(xpOn(all, now) / DAY_LIMIT) * 100} /></div>
          {past.length === 0 && <p className="empty">Tasks you finish are kept here, so you can look back on them.</p>}
          <div>{past.slice(0, 5).map((t) => <div className="row past" key={t.id}><span className="grow">{t.name}</span><small>{dayWord(t.done!, now)}</small></div>)}</div>
          {past.length > 0 && <div className="panel-foot"><button className="quiet" onClick={() => setOpen({ kind: 'finished' })}>See all finished tasks</button></div>}
        </Panel>
      </div>

      {open?.kind === 'task' && <TaskForm task={open.task} lists={lists} now={now} onClose={() => setOpen(null)} />}
      {open?.kind === 'list' && <ListForm list={open.list} lists={lists} onClose={() => setOpen(null)} onAdded={setPicked} />}
      {open?.kind === 'finished' && <Finished tasks={past} now={now} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Today's tasks, for the Today page. */
export function TodoPanel({ open }: { open: () => void }) {
  useStore();
  const now = useToday();
  const lists = data.lists();
  const tasks = groups(data.tasks(), now).today;
  return (
    <Panel className="list" title="To do" side={<button className="link" aria-label="Open to do" onClick={open}>Open</button>}>
      {tasks.length === 0 && <p className="empty">Nothing due today.</p>}
      {tasks.map((t) => <Item key={t.id} task={t} lists={lists} now={now} />)}
    </Panel>
  );
}

export const Section = ({ title, side, children }: { title: string; side?: React.ReactNode; children: React.ReactNode }) => (
  <section aria-label={title}>
    <header className="section-head"><h2>{title}</h2><span>{side}</span></header>
    {children}
  </section>
);

function Item({ task: t, lists, now }: { task: Task; lists: List[]; now: Day }) {
  const list = data.listOf(t, lists);
  return (
    <button className={`item ${t.done ? 'crossed' : ''}`} aria-pressed={!!t.done} onClick={() => void data.toggle(t)}>
      <Tick on={!!t.done} colour={list.colour} />
      <span className="grow"><b>{t.name}</b><small>{noteFor(t, list.name, now)}</small></span>
      {t.high && !t.done && <span className="high">High</span>}
      {t.due && t.due > now && !t.done && <span className="muted date">{dateText(t.due, now)}</span>}
    </button>
  );
}

export function Row({ task: t, lists, now, steps, edit }: { task: Task; lists: List[]; now: Day; steps: boolean; edit: () => void }) {
  return (
    <>
      <div className="habit">
        <Item task={t} lists={lists} now={now} />
        <button className="link" aria-label={`Edit ${t.name}`} onClick={edit}>Edit</button>
      </div>
      {steps && !t.done && !!t.steps?.length && (
        <div className="steps">
          {t.steps.map((s) => (
            <button key={s.id} className={`item ${s.done ? 'crossed' : ''}`} aria-pressed={s.done} onClick={() => void data.toggleStep(t, s.id)}>
              <Tick on={s.done} colour={data.listOf(t, lists).colour} /><b>{s.name}</b>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const ListButton = ({ name, colour, count, on, pick }: { name: string; colour: string; count: number; on: boolean; pick: () => void }) => (
  <button className="list-button" aria-pressed={on} onClick={pick}><i style={{ background: colour }} /><span className="grow">{name}</span><span className="figure">{count}</span></button>
);

/** Type and press Enter. The buttons below only matter when you want more than that. */
export function QuickAdd({ lists, list, now, phone }: { lists: List[]; list?: string; now: Day; phone?: boolean }) {
  const fresh = (l: string): Draft => ({ name: '', list: l, due: now });
  const [draft, setDraft] = useState(() => fresh(list ?? lists[0].id));
  const [part, setPart] = useState<'date' | 'list' | 'repeat' | 'more' | null>(null);
  // Left open overnight, "today" should still mean today.
  const [day, setDay] = useState(now);
  if (day !== now) {
    setDay(now);
    if (draft.due === day) setDraft({ ...draft, due: now });
  }
  const change: Change = (more) => setDraft((d) => ({ ...d, ...more }));
  const chosen = lists.find((l) => l.id === draft.list) ?? lists[0];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    void data.addTask({ ...draft, list: chosen.id });
    setDraft(fresh(chosen.id));
    setPart(null);
  };
  const chip = (id: typeof part, text: string, set = false) => (
    <button type="button" className={set ? 'set' : ''} aria-expanded={part === id} onClick={() => setPart(part === id ? null : id)}>{text}</button>
  );
  return (
    <form className="quick" onSubmit={submit}>
      <input autoFocus={!phone} enterKeyHint="done" maxLength={200} aria-label="New task" value={draft.name} onChange={(e) => change({ name: e.target.value })} placeholder={phone ? 'Add a task' : 'Add a task and press Enter'} />
      {phone && <button className="round" aria-label="Add task" disabled={!draft.name.trim()}>+</button>}
      {(!phone || draft.name || part) && <div className="choices">
        {chip('date', draft.due ? dateText(draft.due, now) : 'No date', draft.due !== now)}
        {chip('list', chosen.name)}
        <button type="button" aria-pressed={!!draft.high} onClick={() => change({ high: !draft.high })}>{draft.high ? 'High priority' : 'Priority'}</button>
        {chip('repeat', draft.repeat ? `Every ${draft.repeat.every}` : 'Repeat', !!draft.repeat)}
        {chip('more', 'Notes and steps', !!draft.notes || !!draft.steps?.length)}
      </div>}
      {part && (
        <div className="quick-part">
          {part === 'date' && <DateField draft={draft} change={change} now={now} />}
          {part === 'list' && <ListField draft={{ ...draft, list: chosen.id }} change={change} lists={lists} />}
          {part === 'repeat' && <RepeatField draft={draft} change={change} />}
          {part === 'more' && <MoreFields draft={draft} change={change} />}
          <button className="primary" disabled={!draft.name.trim()}>Add task</button>
        </div>
      )}
    </form>
  );
}

function DateField({ draft, change, now }: { draft: Draft; change: Change; now: Day }) {
  const options: [string, Day | undefined][] = [['Today', now], ['Tomorrow', addDays(now, 1)], ['Next Monday', addDays(weekStart(now), 7)], ['No date', undefined]];
  return (
    <fieldset>
      <legend>When?</legend>
      <div className="choices">
        {options.map(([name, due]) => <button type="button" key={name} aria-pressed={draft.due === due} onClick={() => change({ due, ...(due ? {} : { repeat: undefined }) })}>{name}</button>)}
        <input type="date" aria-label="Other date" value={draft.due ?? ''} onChange={(e) => change({ due: e.target.value || undefined })} />
      </div>
    </fieldset>
  );
}

const ListField = ({ draft, change, lists }: { draft: Draft; change: Change; lists: List[] }) => (
  <fieldset>
    <legend>Which list?</legend>
    <div className="choices">{lists.map((l) => <button type="button" key={l.id} aria-pressed={draft.list === l.id} onClick={() => change({ list: l.id })}>{l.name}</button>)}</div>
  </fieldset>
);

const RepeatField = ({ draft, change }: { draft: Draft; change: Change }) => (
  <fieldset>
    <legend>Does it come back?</legend>
    <div className="choices">
      <button type="button" aria-pressed={!draft.repeat} onClick={() => change({ repeat: undefined })}>No</button>
      {EVERY.map((every) => <button type="button" key={every} aria-pressed={draft.repeat?.every === every} onClick={() => change({ repeat: { every, from: '' } })}>Every {every}</button>)}
    </div>
  </fieldset>
);

function MoreFields({ draft, change }: { draft: Draft; change: Change }) {
  const steps = draft.steps ?? [];
  const [next, setNext] = useState('');
  const set = (id: string, more: Partial<Step>) => change({ steps: steps.map((s) => (s.id === id ? { ...s, ...more } : s)) });
  const add = () => {
    if (next.trim()) change({ steps: [...steps, { id: newId(), name: next.trim(), done: false }] });
    setNext('');
  };
  return (
    <>
      <label>Notes<textarea rows={3} maxLength={5000} value={draft.notes ?? ''} onChange={(e) => change({ notes: e.target.value })} /></label>
      <fieldset>
        <legend>Smaller steps</legend>
        {steps.map((s) => (
          <div className="row" key={s.id}>
            <input className="grow" aria-label="Step" maxLength={200} value={s.name} onChange={(e) => set(s.id, { name: e.target.value })} />
            <button type="button" className="link" aria-label={`Remove ${s.name}`} onClick={() => change({ steps: steps.filter((x) => x.id !== s.id) })}>Remove</button>
          </div>
        ))}
        {/* Enter adds the step here, instead of saving the whole task. */}
        <input aria-label="Add a step" placeholder="Add a step and press Enter" maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} onBlur={add}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      </fieldset>
    </>
  );
}

export function TaskForm({ task, lists, now, onClose }: { task: Task; lists: List[]; now: Day; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>({ ...task, list: data.listOf(task, lists).id });
  const [sure, setSure] = useState(false);
  const change: Change = (more) => setDraft((d) => ({ ...d, ...more }));
  const ready = draft.name.trim() !== '';
  return (
    <Dialog title="Edit task" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!ready) return; void data.editTask(task, draft); onClose(); }}>
        <label>Task<input autoFocus maxLength={200} value={draft.name} onChange={(e) => change({ name: e.target.value })} /></label>
        <DateField draft={draft} change={change} now={now} />
        <ListField draft={draft} change={change} lists={lists} />
        <fieldset>
          <legend>Priority</legend>
          <div className="choices">
            <button type="button" aria-pressed={!draft.high} onClick={() => change({ high: false })}>Normal</button>
            <button type="button" aria-pressed={!!draft.high} onClick={() => change({ high: true })}>High</button>
          </div>
        </fieldset>
        <RepeatField draft={draft} change={change} />
        <MoreFields draft={draft} change={change} />
        <div className="form-foot">
          <button className="primary" disabled={!ready}>Save</button>
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          <Remove sure={sure} ask={() => setSure(true)} text={task.done ? 'its XP' : task.repeat ? 'stop repeating' : 'its notes'} go={() => { void data.deleteTask(task); onClose(); }} />
        </div>
      </form>
    </Dialog>
  );
}

function ListForm({ list, lists, onClose, onAdded }: { list?: List; lists: List[]; onClose: () => void; onAdded: (id: string) => void }) {
  const [name, setName] = useState(list?.name ?? '');
  const [sure, setSure] = useState(false);
  const other = lists.find((l) => l.id !== list?.id);
  const ready = name.trim() !== '';
  return (
    <Dialog title={list ? 'Edit list' : 'New list'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!ready) return; if (list) void data.renameList(list, name.trim()); else onAdded(data.addList(name.trim())); onClose(); }}>
        <label>Name<input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Holiday" /></label>
        {list && other && <p className="muted small">If you delete this list, its tasks move to {other.name}.</p>}
        <div className="form-foot">
          <button className="primary" disabled={!ready}>Save</button>
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
          {list && other && <Remove sure={sure} ask={() => setSure(true)} text="move its tasks" go={() => { void data.deleteList(list, other.id); onClose(); }} />}
        </div>
      </form>
    </Dialog>
  );
}

function Finished({ tasks, now, onClose }: { tasks: Task[]; now: Day; onClose: () => void }) {
  const [shown, setShown] = useState(100);
  return (
    <Dialog title="Finished tasks" onClose={onClose}>
      <div className="history">
        {tasks.slice(0, shown).map((t) => (
          <div className="row" key={t.id}>
            <span className="grow"><b>{t.name}</b><small>{t.done!.slice(0, 4) === now.slice(0, 4) ? dayWord(t.done!, now) : `${shortDay(t.done!)} ${t.done!.slice(0, 4)}`}</small></span>
            <button className="link" aria-label={`Put back ${t.name}`} onClick={() => void data.reopen(t)}>Put back</button>
          </div>
        ))}
        {tasks.length === 0 && <p className="empty">Nothing here yet.</p>}
        {tasks.length > shown && <button className="link" onClick={() => setShown(shown + 100)}>Show more</button>}
      </div>
      <div className="form-foot"><button className="quiet" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}
