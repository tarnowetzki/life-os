import { useEffect, useMemo, useRef, useState } from 'react';
import { saveWeight } from '../core/body';
import type { Day } from '../core/dates';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { timer } from '../modules/deepwork/data';
import { LENGTHS } from '../modules/deepwork/logic';
import { startFocus } from '../modules/deepwork/Timer';
import { waterOn } from '../modules/others';
import { drink, drunk, goals } from '../modules/water/data';
import { goalOn, litres, SIZES } from '../modules/water/logic';
import type { useDay } from '../screens/Today';
import { addTask, finish, lists, tasks } from '../todo/data';
import { groups } from '../todo/logic';
import { find, quick, type Entry } from './logic';
import './search.css';

interface Hit extends Entry {
  note: string;
  /** What to say when it is done. Pages say nothing, they open. */
  said?: () => string;
  go: () => unknown;
}

/** Opens pages and logs small things from the keyboard. */
/** One focus at a time, and none for who switched Deep work off. */
const noFocus = () => !!timer() || !settings.moduleOn('deepwork');

export function Search({ pages, items, now, go, close, say }: { pages: { id: string; name: string }[]; items: ReturnType<typeof useDay>['items']; now: Day; go: (page: string) => void; close: () => void; say: (text: string) => void }) {
  const { version } = useStore();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!box.current!.open) box.current!.showModal(); }, []);

  const water = () => `Water: ${litres(drunk(now))} of ${litres(goalOn(goals(), now))}`;
  const addWater = (ml: number): Hit => ({ id: `water${ml}`, name: `Add ${ml} ml of water`, words: 'drink glass', note: 'Log', said: water, go: () => drink(ml, now) });
  const task = (name: string): Hit => ({ id: 'task', name: `Add "${name}" to your to-do list`, note: 'To do', said: () => `Added to your list: ${name}`, go: () => addTask({ name, list: lists()[0].id }) });
  const all = useMemo<Hit[]>(() => [
    ...pages.map((p, i) => ({ id: `page/${p.id}`, name: p.name, words: 'open page go', note: 'Open page', weight: 3 - i / 100, go: () => go(p.id) })),
    ...(waterOn() ? SIZES.map(addWater) : []),
    ...items.filter((i) => !i.done).map((i) => ({ id: `${i.module}/${i.key}`, name: i.name, words: `tick done ${i.module}`, note: i.toggle ? 'Tick off' : 'Open', said: i.toggle && (() => `Done: ${i.name}`), go: i.toggle ?? (() => go(i.module)) })),
    ...groups(tasks(), now).today.filter((t) => !t.done).map((t) => ({ id: `task/${t.id}`, name: t.name, words: 'tick done task', note: 'Tick off', said: () => `Done: ${t.name}`, go: () => finish(t, now) })),
    ...(noFocus() ? [] : LENGTHS.map((n) => ({ id: `focus${n}`, name: `Focus for ${n} minutes`, words: 'timer deep work start', note: 'Start', go: () => startFocus(n) }))),
    { id: 'plan', name: 'Plan your day', words: 'timeline blocks', note: 'Open', go: () => go('today/plan') },
    { id: 'block', name: 'Add a block to today', words: 'plan timeline new', note: 'Create', go: () => go('today/block') },
    { id: 'goal', name: 'New goal', words: 'add create', note: 'Create', go: () => go('goals/new') },
  ], [version, now, pages, items]);

  const typed = text.trim(), q = quick(typed);
  const direct: Hit[] = q?.kind === 'water' && waterOn() ? [addWater(q.ml)]
    : q?.kind === 'weight' ? [{ id: 'weight', name: `Save ${q.kg} kg as your weight today`, note: 'Log', said: () => `Weight saved: ${q.kg} kg`, go: () => saveWeight(q.kg, now) }]
    : q?.kind === 'focus' && !noFocus() ? [{ id: 'focus', name: `Focus for ${q.minutes} minutes${q.label ? ` on ${q.label}` : ''}`, note: 'Start', go: () => startFocus(q.minutes, q.label) }]
    : q?.kind === 'task' ? [task(q.name)] : [];
  const found = typed ? find(all, typed, 7) : all.slice(0, 8);
  const hits = [...direct, ...found, ...(typed && q?.kind !== 'task' && !(direct.length && !found.length) ? [task(typed)] : [])];
  const on = Math.min(at, hits.length - 1);
  useEffect(() => { void list.current?.children[on]?.scrollIntoView({ block: 'nearest' }); }, [on]);
  const run = async (h?: Hit) => {
    if (!h) return;
    close();
    await h.go();
    if (h.said) say(h.said());
  };
  return (
    <dialog ref={box} className="search" aria-label="Search" onClose={close} onMouseDown={(e) => e.target === box.current && close()}>
      <input
        autoFocus role="combobox" aria-expanded="true" aria-controls="search-list" aria-activedescendant={`hit-${on}`} aria-label="Open a page or log something" placeholder="Open a page or log something" maxLength={120} value={text}
        onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((on + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length); }
          if (e.key === 'Enter') { e.preventDefault(); void run(hits[on]); }
        }}
      />
      <div id="search-list" role="listbox" aria-label="Results" ref={list}>
        {hits.map((h, i) => <button key={h.id} id={`hit-${i}`} role="option" aria-selected={i === on} tabIndex={-1} onMouseMove={() => setAt(i)} onClick={() => void run(h)}><span>{h.name}</span><small>{h.note}</small></button>)}
      </div>
      <p className="muted small">Try "water 500", "weight 78.4", "focus 50 thesis" or "todo buy oats".</p>
    </dialog>
  );
}
