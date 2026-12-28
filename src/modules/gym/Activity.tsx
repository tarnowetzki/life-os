import { useState, type ReactNode } from 'react';
import { longDay, shortDay, type Day } from '../../core/dates';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Panel } from '../../ui/parts';
import * as data from './data';
import { cap, f1, MUSCLES, TUNING, type Activity as Logged, type Muscle } from './logic';
import { Body, KINDS, num, Segments, SHADES, Stepper, Suggest } from './parts';

export interface Form {
  name: string;
  /** What is typed in the name box, or null when it isn't being changed. */
  query: string | null;
  minutes: string;
  km: string;
  effort: number;
  style: 'steady' | 'intervals';
  rounds: string;
  hard: string;
  easy: string;
  muscles: Muscle[];
  saved?: string;
}
export const EFFORTS = [{ id: 0, name: 'Easy' }, { id: 1, name: 'Moderate' }, { id: 2, name: 'Hard' }];
const STYLES = [{ id: 'steady', name: 'Steady' }, { id: 'intervals', name: 'Intervals' }] as const;

/** Starts from the last time, so usually only a number or two has to change. */
export function blankForm(kind: 'cardio' | 'sport', until?: Day, name = data.lastOf(kind, undefined, until)?.name ?? (kind === 'cardio' ? 'Run' : 'Football')): Form {
  return formOf(name, data.lastOf(kind, name, until));
}
export function formOf(name: string, last?: Logged): Form {
  return {
    name, query: null,
    minutes: String(last?.minutes ?? 30), km: last?.km ? String(last.km) : '', effort: last?.effort ?? 1,
    style: last?.intervals ? 'intervals' : 'steady',
    rounds: String(last?.intervals?.rounds ?? 8), hard: String(last?.intervals?.hard ?? 60), easy: String(last?.intervals?.easy ?? 60),
    muscles: last?.muscles ?? data.KNOWN[name]?.muscles ?? [],
  };
}

function speed(name: string, minutes: number, km: number): string {
  const how = name in data.KNOWN ? data.KNOWN[name].speed : 'pace';
  if (!how || !minutes || !km) return '';
  if (how === 'speed') return `${f1((km / minutes) * 60)} km/h`;
  const s = Math.round((minutes / km) * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} per km`;
}

export function Activity({ kinds, kind, form: f, onForm, overview, past: edit }: {
  kinds: ReactNode; kind: 'cardio' | 'sport'; form: Form; onForm: (f: Form) => void; overview?: () => void;
  /** Set when this comes from the calendar. Saving then goes straight back to it. */
  past?: data.Edit;
}) {
  useStore();
  const today = useToday();
  const now = edit?.day ?? today;
  const old = edit?.activity;
  const [over, setOver] = useState<Muscle | null>(null);
  const cardio = kind === 'cardio';
  const saved = f.saved ? data.activities().find((a) => a.id === f.saved) : undefined;
  const set = (change: Partial<Form>) => { if (!saved) onForm({ ...f, ...change }); };
  const choose = (name: string) => {
    if (saved) return;
    const fresh = blankForm(kind, edit?.day, name);
    // Correcting the name of something already logged leaves its numbers alone.
    onForm(old ? { ...f, name, query: null, muscles: fresh.muscles } : fresh);
  };

  const names = data.activityNames(kind);
  const query = (f.query ?? '').trim();
  const same = (name: string) => name.toLowerCase() === query.toLowerCase();
  const hits = !query || query === f.name ? [] : [
    ...names.filter((n) => n.name.toLowerCase().includes(query.toLowerCase())).map((n) => ({ key: n.name, name: n.name, note: n.done ? 'Done before' : '', pick: () => choose(n.name) })),
    ...(names.some((n) => same(n.name)) ? [] : [{ key: 'new', name: `Use "${cap(query)}"`, note: 'New', pick: () => choose(cap(query)) }]),
  ];
  const recent = names.filter((n) => n.done).slice(0, 5);

  const minutes = num(f.minutes);
  const km = cardio ? num(f.km) : 0;
  const past = data.activities().filter((a) => a.kind === kind && a.name === f.name && a.id !== f.saved && a.id !== old?.id && a.day <= now && (!old || a.day < now || a.at < old.at));
  const last = past.at(-1);
  const useKm = cardio && (last ? !!last.km || km > 0 : km > 0);
  const value = (a: { minutes: number; km?: number }) => (useKm ? a.km ?? 0 : a.minutes);
  const unit = useKm ? 'km' : 'min';
  const bars = [...past.slice(-9), { id: 'now', day: now, minutes, km }];
  const top = Math.max(1, ...bars.map(value));
  const longest = Math.max(0, ...past.map(value));
  const mine = value({ minutes, km });

  const save = () => {
    const id = data.saveActivity({
      day: now, kind, name: f.name, minutes, effort: f.effort, muscles: f.muscles,
      ...(km ? { km } : {}),
      ...(cardio && f.style === 'intervals' ? { intervals: { rounds: num(f.rounds), hard: num(f.hard), easy: num(f.easy) } } : {}),
    }, old);
    if (edit) return overview?.();
    onForm({ ...f, query: null, saved: id });
  };
  const undo = () => {
    void data.deleteActivity(saved!.id);
    onForm({ ...f, saved: undefined });
  };
  const box = (label: string, key: 'minutes' | 'km' | 'rounds' | 'hard' | 'easy', step: number) => (
    <div className="field"><span className="muted">{label}</span><Stepper label={label} value={f[key]} step={step} disabled={!!saved} onChange={(v) => set({ [key]: v })} /></div>
  );

  return (
    <>
      <div className="gym-main">
        {kinds}
        <div>
          <h2 className="page-title">{KINDS[kind].name}</h2>
          <span className="muted">{longDay(now)}. {old ? 'Change what you need, then save.' : last ? `Filled in with your last ${f.name.toLowerCase()}, ${last.day === today ? 'today' : shortDay(last.day)}.` : 'First time, so nothing is filled in from before.'}</span>
        </div>
        <Panel className="activity">
          <div className="field">
            <span className="muted">{cardio ? 'What did you do?' : 'Which sport?'}</span>
            <Suggest
              label={cardio ? 'What did you do?' : 'Which sport?'} hint={cardio ? 'Type an activity, for example swim' : 'Type any sport'}
              value={f.query ?? f.name} hits={hits} onType={(v) => set({ query: v })} onBlur={() => set({ query: null })} onEscape={() => set({ query: null })}
            />
            {recent.length > 0 && <div className="row wrap">{recent.map((n) => <button key={n.name} className="pill" aria-pressed={n.name === f.name} onClick={() => choose(n.name)}>{n.name}</button>)}</div>}
          </div>
          <div className="fields">
            {box('Minutes', 'minutes', 5)}
            {cardio && box('Distance in km, optional', 'km', 0.5)}
            {cardio && <div className="field"><span className="muted">Style</span><Segments label="Style" options={STYLES} value={f.style} onPick={(style) => set({ style })} /></div>}
          </div>
          {cardio && f.style === 'intervals' && (
            <div className="fields">
              {box('Rounds', 'rounds', 1)}{box('Seconds hard', 'hard', 15)}{box('Seconds easy', 'easy', 15)}
              <span className="field-note">{f1((num(f.rounds) * num(f.hard)) / 60)} min hard, {f1((num(f.rounds) * num(f.easy)) / 60)} min easy</span>
            </div>
          )}
          <div className="field"><span className="muted">How hard was it?</span><Segments label="How hard was it?" options={EFFORTS} value={f.effort} onPick={(effort) => set({ effort })} /></div>
          <div className="field">
            <span className="muted">{!f.muscles.length ? 'Which muscles did it use?' : last || f.name in data.KNOWN ? 'Muscles used, already picked for you' : 'Muscles used'}</span>
            <div className="row wrap">
              {MUSCLES.map((m) => <button key={m} className="chip" aria-pressed={f.muscles.includes(m)} onClick={() => set({ muscles: f.muscles.includes(m) ? f.muscles.filter((x) => x !== m) : [...f.muscles, m] })}>{cap(m)}</button>)}
            </div>
          </div>
        </Panel>
      </div>
      <div className="gym-side">
        <Panel title={useKm ? 'Distance' : 'Time'} side={speed(f.name, minutes, km) || EFFORTS[f.effort].name}>
          <div className="huge">{f1(mine)} {unit}</div>
          <div className="bars">
            {bars.map((b, i) => {
              const isNow = i === bars.length - 1;
              const [, m, d] = b.day.split('-').map(Number);
              return (
                <div key={b.id} title={`${isNow && !edit ? 'Now' : shortDay(b.day)}: ${b.km ? `${f1(b.km)} km, ` : ''}${f1(b.minutes)} min`}>
                  <span><i className={isNow ? 'now' : ''} style={{ height: `${Math.max(3, (value(b) / top) * 100)}%`, background: KINDS[kind].colour }} /></span>
                  <small>{isNow && !edit ? 'Now' : `${d}/${m}`}</small>
                </div>
              );
            })}
          </div>
          <span className="muted">{!last ? 'First one. Your graph starts here.' : mine > longest ? `Your longest yet, ${f1(mine - longest)} ${unit} more than before` : `Longest so far ${f1(longest)} ${unit}`}</span>
        </Panel>
        <Panel title="Muscles used" side={over ? `${cap(over)}: ${f.muscles.includes(over) ? 'used' : 'not used'}` : f.muscles.length ? 'Adjust them in the form' : 'Pick them in the form'}>
          <Body height={270} label={`Used: ${f.muscles.join(', ') || 'none picked'}.`} colour={(m) => SHADES[f.muscles.includes(m) ? f.effort + 1 : 0]} over={over} onOver={setOver} />
        </Panel>
        {saved ? (
          <Panel title="Saved">
            <p role="status">{f.name}, {f1(saved.minutes)} min{saved.km ? `, ${f1(saved.km)} km` : ''}{data.days().get(saved.day)?.length === 1 ? `, +${TUNING.xpPerDay} XP` : ''}</p>
            <div className="row">
              {overview && <button className="primary grow" onClick={overview}>See your overview</button>}
              <button className="link" onClick={undo}>Undo</button>
            </div>
          </Panel>
        ) : (
          <Panel>
            <button className="primary" disabled={!minutes} onClick={save}>{old ? 'Save changes' : `Save ${f.name.toLowerCase()}`}</button>
            {edit && <button className="link" onClick={overview}>Cancel</button>}
          </Panel>
        )}
      </div>
    </>
  );
}
