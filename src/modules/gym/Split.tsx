import { useState } from 'react';
import { WEEKDAYS } from '../../core/dates';
import { newId, useStore } from '../../core/store';
import { Panel } from '../../ui/parts';
import * as data from './data';
import { cap, count, f1, listing, MUSCLES, weeklyLoad, type Muscle, type Planned, type Split as Plan } from './logic';
import { Ask, Body, Field, FindExercise, Segments, SHADES } from './parts';

const MODES = [{ id: 'order', name: 'In order' }, { id: 'week', name: 'Fixed weekdays' }] as const;
const SCALE = ['None', 'Under 5', '5 to 9', '10 or more'];
const shade = (n: number) => SHADES[n <= 0 ? 0 : n < 5 ? 1 : n < 10 ? 2 : 3];
const between = (text: string, max: number) => Math.min(max, Math.max(1, parseInt(text) || 1));

export function Split() {
  useStore();
  const [adding, setAdding] = useState<string | null>(null);
  const [over, setOver] = useState<Muscle | null>(null);
  const [ask, setAsk] = useState<{ kind: 'preset' | 'workout'; id: string; name: string } | null>(null);
  const split = data.split();
  const load = weeklyLoad(split, data.find);
  const none = MUSCLES.filter((m) => !load[m]);

  const save = (change: Partial<Plan>) => void data.saveSplit({ ...split, ...change });
  const editWorkout = (id: string, change: Partial<Plan['workouts'][number]>) => save({ workouts: split.workouts.map((w) => (w.id === id ? { ...w, ...change } : w)) });
  const pickPreset = (id: string) => {
    setAdding(null);
    void data.saveSplit(data.presetSplit(id));
  };
  const addWorkout = () => {
    const id = newId();
    save({ workouts: [...split.workouts, { id, name: `Workout ${split.workouts.length + 1}`, exercises: [] }] });
    setAdding(id);
  };
  const deleteWorkout = (id: string) => save({ workouts: split.workouts.filter((w) => w.id !== id), week: split.week.map((w) => (w === id ? null : w)) });

  return (
    <>
      <div className="gym-main split-main">
        <Panel>
          <div className="gym-title"><h2 className="page-title">My split</h2><Segments label="How the days work" options={MODES} value={split.mode} onPick={(mode) => save({ mode })} /></div>
          <span className="muted">Start from a ready-made split, then change anything below</span>
          <div className="row wrap">
            {data.presets.map((p) => <button key={p.id} className="pill" aria-pressed={p.id === split.preset} onClick={() => (data.hasSplit() ? setAsk({ kind: 'preset', ...p }) : pickPreset(p.id))}>{p.name}</button>)}
          </div>
          {split.mode === 'week' ? (
            <>
              <div className="week">
                {split.week.map((id, i) => {
                  const at = split.workouts.findIndex((w) => w.id === id);
                  const name = split.workouts[at]?.name ?? 'Rest';
                  const after = split.workouts[at + 1]?.id ?? null;
                  return (
                    <button key={WEEKDAYS[i]} className="slot" aria-pressed={at >= 0} aria-label={`${WEEKDAYS[i]}: ${name}. Click to change`} onClick={() => save({ week: split.week.map((w, j) => (j === i ? after : w)) })}>
                      <span className="muted">{WEEKDAYS[i]}</span><b>{name}</b>
                    </button>
                  );
                })}
              </div>
              <span className="muted">Click a day to switch it between your workouts and rest.</span>
            </>
          ) : (
            <>
              <div className="row wrap">
                {split.workouts.map((w) => <span className="row" key={w.id}><b className="chain">{w.name}</b><span className="muted" aria-hidden="true">→</span></span>)}
                <span className="muted">then back to the start</span>
                <span className="row push">
                  <button className="icon" aria-label="Fewer times a week" disabled={split.times <= 1} onClick={() => save({ times: split.times - 1 })}>−</button>
                  <b>{count(split.times, 'time')} a week</b>
                  <button className="icon" aria-label="More times a week" disabled={split.times >= 7} onClick={() => save({ times: split.times + 1 })}>+</button>
                </span>
              </div>
              <span className="muted">The app opens on whichever workout comes next, so a missed day never breaks the plan.</span>
            </>
          )}
        </Panel>
        <span className="muted">Each exercise has its sets and a rep range. Go past the top of the range and the app moves you up in weight.</span>
        <div className="workouts">
          {split.workouts.map((w) => {
            const set = (exercises: Planned[]) => editWorkout(w.id, { exercises });
            const change = (j: number, c: Partial<Planned>) => set(w.exercises.map((p, k) => (k === j ? { ...p, ...c } : p)));
            const up = (j: number) => {
              const l = [...w.exercises];
              l.splice(j - 1, 0, ...l.splice(j, 1));
              set(l);
            };
            return (
              <Panel key={w.id} className="workout">
                <div className="row">
                  <Field className="workout-name" label="Workout name" max={24} value={w.name} onSave={(name) => editWorkout(w.id, { name })} />
                  <button className="icon" aria-label={`Delete ${w.name}`} disabled={split.workouts.length < 2} onClick={() => setAsk({ kind: 'workout', id: w.id, name: w.name })}>×</button>
                </div>
                {w.exercises.map((p, j) => {
                  const e = data.find(p.exercise);
                  if (!e) return null;
                  const reps = e.type === 'time' ? 'seconds' : 'reps';
                  return (
                    <div className="planned" key={p.exercise}>
                      <span className="grow"><b>{e.name}</b><small>{cap(e.main)}{e.type === 'time' ? ', in seconds' : ''}</small></span>
                      <Field whole label={`Sets of ${e.name}`} value={String(p.sets)} onSave={(v) => change(j, { sets: between(v, 10) })} />
                      <span className="muted">×</span>
                      <Field whole label={`Lowest ${reps} of ${e.name}`} value={String(p.low)} onSave={(v) => change(j, { low: between(v, 600), high: Math.max(p.high, between(v, 600)) })} />
                      <span className="muted">to</span>
                      <Field whole label={`Highest ${reps} of ${e.name}`} value={String(p.high)} onSave={(v) => change(j, { high: Math.max(p.low, between(v, 600)) })} />
                      <button className="icon thin" aria-label={`Move ${e.name} up`} disabled={!j} onClick={() => up(j)}>↑</button>
                      <button className="icon thin" aria-label={`Remove ${e.name}`} onClick={() => set(w.exercises.filter((_, k) => k !== j))}>×</button>
                    </div>
                  );
                })}
                <div className="workout-foot">
                  {adding === w.id ? (
                    <FindExercise autoFocus hint="Type an exercise name" have={w.exercises.map((p) => p.exercise)} onClose={() => setAdding(null)} onPick={(id) => { set([...w.exercises, data.plan(data.find(id)!)]); setAdding(null); }} />
                  ) : (
                    <><button className="link" onClick={() => setAdding(w.id)}>Add an exercise</button><span className="muted">{count(w.exercises.reduce((n, p) => n + p.sets, 0), 'set')}</span></>
                  )}
                </div>
              </Panel>
            );
          })}
          <button className="slot add" onClick={addWorkout}>Add a workout</button>
        </div>
      </div>
      <div className="gym-side">
        <Panel title="Sets each muscle gets a week">
          <span className="muted">{over ? `${cap(over)}: ${count(load[over], 'set')} a week` : 'Point at a muscle for its number'}</span>
          <Body height={330} label={`Sets a week: ${MUSCLES.map((m) => `${m} ${f1(load[m])}`).join(', ')}.`} colour={(m) => shade(load[m])} over={over} onOver={setOver} />
          <div className="legend">{SCALE.map((name, i) => <span key={name} className="muted"><i style={{ background: SHADES[i] }} />{name}</span>)}</div>
          <p>{!none.length ? 'Every muscle gets some work.' : none.length > 6 ? 'Add exercises to fill in the body.' : `Nothing trains your ${listing(none, 'or')} yet.`}</p>
          <span className="muted">A set counts fully for the main muscle and half for the muscles that help.</span>
        </Panel>
      </div>
      {ask?.kind === 'preset' && <Ask title={`Start over with ${ask.name}?`} text="This replaces the workouts in your split. Everything you have logged stays." yes="Replace my split" onYes={() => pickPreset(ask.id)} onClose={() => setAsk(null)} />}
      {ask?.kind === 'workout' && <Ask title={`Delete ${ask.name}?`} text="This takes the workout out of your split. Everything you have logged stays." yes="Delete it" onYes={() => deleteWorkout(ask.id)} onClose={() => setAsk(null)} />}
    </>
  );
}
