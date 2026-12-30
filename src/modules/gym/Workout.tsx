import { useReducer, useState, type ReactNode } from 'react';
import { weightOn } from '../../core/body';
import { longDay } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Panel, Tick } from '../../ui/parts';
import * as data from './data';
import {
  addLoad, advise, adviceText, bestOf, cap, compare, count, f1, kgText, liftRank, loadText, MUSCLES, nextWorkout, noLoad, RANKED, rangeText, setsText, setText, startSets, trend, TUNING, unitOf, withUnit,
  type Exercise, type Muscle, type Session, type SetDone, type Unit,
} from './logic';
import { Body3D, Credit } from './Body3D';
import { FindExercise, num, Segments, SHADES, Stepper, Trend } from './parts';

type Row = data.Draft['exercises'][number];
const parse = (s: data.DraftSet): SetDone => ({ kg: num(s.kg), reps: Math.round(num(s.reps)) });
/** Something you lift needs a weight. Your own weight and holds don't. */
const filled = (s: data.DraftSet, e: Exercise) => num(s.reps) >= 1 && (e.type !== 'weight' || num(s.kg) > 0);
const total = (sets: SetDone[]) => sets.reduce((n, s) => n + s.kg * s.reps, 0);
const big = (n: number) => Math.round(n).toLocaleString('en-GB');
const focus = (id: string) => void setTimeout(() => document.getElementById(id)?.focus(), 60);
const shade = (n: number) => SHADES[n <= 0 ? 0 : n < 2 ? 1 : n < 5 ? 2 : 3];
/** Keeps "75 kg × 8" on one line. */
const together = (text: string) => text.replace(/ (kg|×) ?/g, '\u00a0$1 ').replace(/× (\d)/g, '×\u00a0$1');
const amount = (n: number, e: Exercise) => (e.type === 'time' ? `${n} s` : count(n, 'rep'));

export interface Finished {
  session: string;
  workout: string;
  rows: Row[];
}

export function Workout({ kinds, picked, onPick, finished, onFinished, see, past, onDone }: {
  kinds: ReactNode;
  picked: string | null; onPick: (id: string | null) => void;
  finished: Finished | null; onFinished: (f: Finished | null) => void;
  /** Left out where there is no Progress screen. */
  see?: (exercise: string) => void;
  /** Set when this isn't the workout of today, but one from the calendar. */
  past?: data.Edit; onDone?: () => void;
}) {
  useStore();
  const now = useToday();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [open, setOpen] = useState(0);
  const [over, setOver] = useState<Muscle | null>(null);
  // Changes to an earlier day are kept here until they are saved, apart from the workout in progress.
  const [own, setOwn] = useState<Record<string, Row[]>>({});
  const old = past?.session;
  const split = data.split();
  const next = nextWorkout(split, past ? data.sessions().filter((s) => s.day <= past.day) : data.sessions(), past?.day ?? now);
  const session = finished ? data.sessions().find((s) => s.id === finished.session) : undefined;
  const id = (session && finished!.workout) ?? picked ?? (past ? undefined : data.openDraft()) ?? next?.workout.id;
  const workout = old ? { id: old.workout, name: old.name, exercises: [] } : split.workouts.find((w) => w.id === id) ?? next?.workout ?? split.workouts[0];

  const draft = session || past ? undefined : data.draft(workout.id);
  const day = past?.day ?? session?.day ?? draft?.day ?? now;
  const until = old ?? session ?? past?.day;
  const bodyWeight = weightOn(day);
  const rows: Row[] = own[workout.id] ?? old?.exercises.map((x) => ({ ...x, sets: x.sets.map((s) => ({ kg: kgText(s.kg), reps: String(s.reps), ok: true })) })) ?? (session && finished!.rows) ?? draft?.exercises ?? workout.exercises.flatMap((p) => {
    const e = data.find(p.exercise);
    return e ? [{ exercise: e.id, low: p.low, high: p.high, sets: startSets(data.history(e.id, until), p, e) }] : [];
  });
  const edit = (change: (rows: Row[]) => void) => {
    const copy = rows.map((r) => ({ ...r, sets: r.sets.map((s) => ({ ...s })) }));
    change(copy);
    if (past) return setOwn({ ...own, [workout.id]: copy });
    data.setDraft(workout.id, copy);
    redraw();
  };

  const list = rows.flatMap((row, i) => {
    const e = data.find(row.exercise);
    if (!e) return [];
    const done = row.sets.filter((s) => s.ok && filled(s, e)).map(parse);
    return [{ row, i, e, done, before: data.history(e.id, until), all: done.length === row.sets.length, best: bestOf(done, e, bodyWeight) }];
  });
  const load = noLoad();
  list.forEach((x) => addLoad(load, x.e, x.done.length));
  const ticked = list.reduce((n, x) => n + x.done.length, 0);
  const kilos = list.reduce((n, x) => n + total(x.done), 0);
  const live = list.find((x) => x.i === open) ?? list[0];

  const toBox = (i: number, j: number, s: data.DraftSet, e: Exercise) => focus(`${e.type === 'weight' && !num(s.kg) ? 'kg' : 'reps'}-${i}-${j}`);
  const tick = (i: number, j: number, e: Exercise, move?: boolean) => {
    const sets = rows[i].sets;
    if (!sets[j].ok && !filled(sets[j], e)) return toBox(i, j, sets[j], e);
    if (!(move && sets[j].ok)) edit((r) => { r[i].sets[j].ok = !sets[j].ok; });
    if (sets.every((s, k) => (k === j ? move || !s.ok : s.ok)) && i < rows.length - 1) setOpen(i + 1);
    if (move) focus(j + 1 < sets.length ? `kg-${i}-${j + 1}` : `kg-${i + 1}-0`);
  };
  const tickAll = (i: number, e: Exercise, all: boolean) => {
    const empty = rows[i].sets.findIndex((s) => !filled(s, e));
    if (!all && empty >= 0) return toBox(i, empty, rows[i].sets[empty], e);
    edit((r) => r[i].sets.forEach((s) => { s.ok = !all; }));
    if (!all && i < rows.length - 1) setOpen(i + 1);
  };
  const tickEverything = () => {
    edit((r) => list.forEach((x) => r[x.i].sets.forEach((s) => { if (filled(s, x.e)) s.ok = true; })));
    setOpen(-1);
  };
  const finish = () => {
    const exercises = list.filter((x) => x.done.length).map(({ row, done }) => ({ exercise: row.exercise, low: row.low, high: row.high, sets: done }));
    if (past) {
      // An exercise this version doesn't know can't be shown, but it isn't thrown away either.
      const unknown = old?.exercises.filter((x) => !data.find(x.exercise)) ?? [];
      data.saveSession({ day, workout: workout.id, name: workout.name, exercises: [...exercises, ...unknown] }, old);
      return onDone!();
    }
    onFinished({ session: data.saveSession({ day, workout: workout.id, name: workout.name, exercises }), workout: workout.id, rows });
    data.setDraft(workout.id, null);
    onPick(null);
    setOpen(-1);
  };
  const undo = () => {
    data.setDraft(workout.id, rows, day);
    void data.deleteSession(session!.id);
    onPick(workout.id);
    onFinished(null);
    setOpen(0);
  };
  const add = (ex: string) => {
    const e = data.find(ex)!;
    const { low, high } = data.rangeFor(ex);
    edit((r) => r.push({ exercise: ex, low, high, sets: startSets(data.history(ex, until), { exercise: ex, sets: 3, low, high }, e) }));
    setOpen(rows.length);
  };

  const isNext = next?.workout.id === workout.id;
  const where = old ? 'Untick a set to leave it out.' : past ? 'Adding it afterwards.' : isNext && next.day !== now ? `Planned for ${longDay(next.day).split(/,? /)[0]}.` : isNext ? 'Next in your split.' : ticked ? 'Not finished yet.' : 'Picked by you.';
  const how = old ? '' : list.some((x) => x.before.length) ? `Filled in from ${past ? 'the time before' : 'last time'}.` : 'Fill in what you lift.';

  return (
    <>
      <div className="gym-main" data-kept={past ? undefined : ''}>
        {kinds}
        <div className="gym-title">
          <div>
            <h2 className="page-title">{/day|workout|body/i.test(workout.name) ? workout.name : `${workout.name} day`}</h2>
            <span className="muted">{longDay(day)}. {session ? 'Saved.' : `${where} ${how}`}</span>
          </div>
          {!old && <Segments label="Which workout" value={workout.id} options={split.workouts} onPick={(w) => { onFinished(null); onPick(w); setOpen(0); }} />}
        </div>
        <Panel className="exercises">
          {list.map(({ row, i, e, done, before, all, best }) => {
            const range = { low: row.low, high: row.high };
            const advice = advise(before, range, e);
            const last = before.at(-1)?.sets;
            const c = compare(done, best, before, range);
            const moved = advice.kind === 'up' && num(row.sets[0].kg) > last![0].kg;
            const swap = advice.kind === 'first' ? null
              : moved ? { name: `Stay at ${loadText(last![0].kg, e) || 'your own weight'}`, sets: last! }
              : { name: advice.kind === 'up' ? 'Move up' : advice.kind === 'back' ? 'Drop back' : 'Use it', sets: advice.sets };
            const flag = past ? '' : all && c.moveUp ? 'Move up next time'
              : c.newBest ? 'New best'
              : all && c.heavier ? `+${kgText(c.heavier)} kg`
              : moved && !done.length ? 'Time to move up'
              : all && c.moreReps ? `+${amount(c.moreReps, e)}` : '';
            const isOpen = open === i;
            return (
              <div className="exercise" key={row.exercise}>
                <button className="exercise-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}>
                  <span className="grow">
                    <span className="exercise-name">{e.name}<Trend label={trend(data.history(e.id), range, unitOf(e, bodyWeight), now).label} /></span>
                    <span className="muted">{all ? setsText(done, e) : last ? `${past ? 'Time before' : 'Last time'} ${setsText(last, e)}` : 'New exercise'}</span>
                  </span>
                  <span className="flag">{flag}</span>
                  <span className="tally">{done.length} of {row.sets.length}</span>
                  <span className="dots">{row.sets.map((s, j) => <i key={j} className={s.ok ? 'on' : ''} />)}</span>
                </button>
                {isOpen && (
                  <div className="sets">
                    {!past && <div className="advice">
                      <span>{together(adviceText(advice, before, range, e))}</span>
                      {swap && !session && (
                        <button className="link" onClick={() => edit((r) => r[i].sets.forEach((s, j) => {
                          const to = swap.sets[j] ?? swap.sets.at(-1)!;
                          if (!s.ok) Object.assign(s, { kg: kgText(to.kg), reps: String(to.reps) });
                        }))}>{swap.name}</button>
                      )}
                    </div>}
                    <div className="set muted">
                      <span /><span className="mid">{e.type === 'weight' ? 'Weight, kg' : 'Added weight, kg'}</span>
                      <span className="mid">{e.type === 'time' ? 'Seconds' : 'Reps'}, {rangeText(range)}</span><span>{past ? 'Time before' : 'Last time'}</span><span />
                    </div>
                    {row.sets.map((s, j) => (
                      <div className="set" key={j}>
                        <span className="muted">Set {j + 1}</span>
                        <Stepper id={`kg-${i}-${j}`} label={`weight, set ${j + 1}`} value={s.kg} step={e.step} disabled={!!session} onChange={(v) => edit((r) => { r[i].sets[j].kg = v; })} onEnter={() => tick(i, j, e, true)} />
                        <Stepper id={`reps-${i}-${j}`} label={`${e.type === 'time' ? 'seconds' : 'reps'}, set ${j + 1}`} whole value={s.reps} step={e.type === 'time' ? 5 : 1} disabled={!!session} onChange={(v) => edit((r) => { r[i].sets[j].reps = v; })} onEnter={() => tick(i, j, e, true)} />
                        <span className="muted">{last?.[j] ? setText(last[j], e) : 'No set'}</span>
                        <button className="set-tick" aria-pressed={s.ok} aria-label={`Set ${j + 1} done`} disabled={!!session} onClick={() => tick(i, j, e)}><Tick on={s.ok} /></button>
                      </div>
                    ))}
                    <div className="row wrap">
                      {!session && (
                        <>
                          <button className="quiet" onClick={() => tickAll(i, e, all)}>{all ? 'Untick all sets' : 'All sets done'}</button>
                          <button className="link" onClick={() => edit((r) => r[i].sets.push({ ...r[i].sets.at(-1)!, ok: !!old }))}>Add a set</button>
                          {row.sets.length > 1 && <button className="link" onClick={() => edit((r) => r[i].sets.pop())}>Remove a set</button>}
                        </>
                      )}
                      {see && <button className="link push" onClick={() => see(e.id)}>See progress</button>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {!session && <div className="exercise-add"><FindExercise hint="Add an exercise, for example lat pulldown" have={rows.map((r) => r.exercise)} onPick={add} /></div>}
        </Panel>
      </div>
      <div className="gym-side">
        {live && (
          <Live
            e={live.e} before={live.before.map((p) => p.best)} now={bestOf(live.row.sets.map(parse), live.e, bodyWeight)} done={live.done.length > 0} unit={unitOf(live.e, bodyWeight)}
            heavier={live.before.length > 0 && num(live.row.sets[0].kg) > live.before.at(-1)!.sets[0].kg}
          />
        )}
        <Panel title={past ? 'Muscles hit' : 'Muscles hit today'} side={over ? `${cap(over)}: ${count(load[over], 'set')}` : 'Fills in as you tick sets'}>
          <Body3D height={400} label={`Shaded by sets done: ${MUSCLES.filter((m) => load[m]).join(', ') || 'none yet'}.`} heat={(m) => (load[m] ? Math.min(1, 0.5 + load[m] * 0.13) : list.some((x) => x.e.main === m) ? 0.17 : 0)} flat={(m) => shade(load[m])} over={over} onOver={setOver} facing={live?.e.main ?? null} />
          <Credit />
        </Panel>
        {session ? <Summary session={session} undo={undo} see={see} /> : (
          <Panel title={`${ticked} of ${rows.reduce((n, r) => n + r.sets.length, 0)} sets done`} side={kilos ? `${big(kilos)} kg lifted` : undefined}>
            <button className="primary" disabled={!ticked} onClick={finish}>{old ? 'Save changes' : past ? 'Save workout' : 'Finish workout'}</button>
            {!old && <button className="link" disabled={!list.some((x) => x.row.sets.some((s) => filled(s, x.e)))} onClick={tickEverything}>I did everything as filled in</button>}
            {past && <button className="link" onClick={onDone}>Cancel</button>}
          </Panel>
        )}
      </div>
    </>
  );
}

/** The last point follows the numbers in the boxes. */
function Live({ e, before, now, heavier, done, unit }: { e: Exercise; before: number[]; now: number; heavier: boolean; done: boolean; unit: Unit }) {
  const old = before.slice(-11);
  const all = [...old, now];
  const some = all.filter((n) => n > 0);
  const low = (some.length ? Math.min(...some) : 0) - 1;
  const high = Math.max(...all) + 1;
  const x = (i: number) => (all.length < 2 ? 206 : 8 + (i / (all.length - 1)) * 198);
  const y = (n: number) => 76 - Math.max(0, Math.min(1, (n - low) / (high - low || 1))) * 66;
  const last = old.at(-1);
  const diff = now - (last ?? 0);
  const text = last === undefined ? ', first time'
    : heavier && diff < 0 ? '. A small dip is normal after moving up.'
    : Math.abs(diff) < 0.05 ? ', same as last time'
    : `, ${f1(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than last time`;
  return (
    <Panel title={e.name} side={{ kg: 'Estimated max', reps: 'Most reps', seconds: 'Longest hold' }[unit]}>
      <div className="live">
        <div><div className="huge">{f1(now)}</div><div className="muted">{unit}{text}</div></div>
        <svg viewBox="0 0 220 84" role="img" aria-label="Recent sessions, with today at the end">
          <path d={old.map((n, i) => `${i ? 'L' : 'M'}${x(i)} ${y(n)}`).join('')} className="live-line" />
          {last !== undefined && <path d={`M${x(old.length - 1)} ${y(last)}L${x(all.length - 1)} ${y(now)}`} className="live-dash" />}
          <circle cx={x(all.length - 1)} cy={y(now)} r="6" fill={done ? '#8fb8ff' : '#060c1f'} stroke="#8fb8ff" strokeWidth="2" />
        </svg>
      </div>
    </Panel>
  );
}

function news(session: Session): string[] {
  const kg = weightOn(session.day);
  const table = data.table();
  return session.exercises.flatMap((x) => {
    const e = data.find(x.exercise);
    if (!e) return [];
    const best = bestOf(x.sets, e, kg);
    const unit = unitOf(e, kg);
    const c = compare(x.sets, best, data.history(e.id, session), x);
    const out: string[] = [];
    if (c.newBest) out.push(unit === 'kg' ? `new best, estimated max up ${f1(c.gain)} kg to ${f1(best)} kg` : `new best, ${withUnit(best, unit)}`);
    if (c.newBest && kg && table && RANKED.includes(e.id)) {
      const [was, is] = [best - c.gain, best].map((n) => liftRank(e.id, n, kg, table));
      if (is.step > was.step) out.push(`you are now ${is.now.name}`);
    }
    if (c.moveUp) out.push(`move up to ${loadText(Math.max(...x.sets.map((s) => s.kg)) + e.step, e)} next time`);
    if (!c.newBest && c.heavier) out.push(`up ${kgText(c.heavier)} kg in weight`);
    if (!c.newBest && !c.heavier && c.moreReps) out.push(`${amount(c.moreReps, e)} more than last time`);
    return out.map((t) => `${e.name}: ${t}`);
  });
}

function Summary({ session, undo, see }: { session: Session; undo: () => void; see?: (e: string) => void }) {
  const sets = session.exercises.flatMap((x) => x.sets);
  const kilos = total(sets);
  const first = data.days().get(session.day)?.length === 1;
  return (
    <Panel title="Workout saved">
      <p role="status">{[count(sets.length, 'set'), kilos ? `${big(kilos)} kg lifted` : '', first ? `+${TUNING.xpPerDay} XP` : ''].filter(Boolean).join(', ')}</p>
      {news(session).map((t) => <div className="news" key={t}><i aria-hidden="true">◆</i><span>{t}</span></div>)}
      <div className="row">
        {see && <button className="primary grow" onClick={() => see(session.exercises[0].exercise)}>See your progress</button>}
        <button className="link" onClick={undo}>Undo</button>
      </div>
    </Panel>
  );
}
