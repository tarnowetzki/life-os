import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import { store, useStore } from '../../core/store';
import { today } from '../../core/dates';
import { distracted, extend, focuses, pauseTimer, resumeTimer, start, stop, targets, timer } from './data';
import { clock, focused, left, LENGTHS, over, perDay, targetOn, XP, type Timer as Running } from './logic';
import './deepwork.css';

const KEY = 'lifeos-focus-open';
/** Only the device where it was started, or opened, shows it full screen. */
let shown = globalThis.localStorage?.getItem(KEY) ?? '';
const show = (id: string) => { shown = id; localStorage.setItem(KEY, id); store.touch(); };
export const focusOpen = () => { const t = timer(); return !!t && t.id === shown; };
export async function startFocus(minutes: number, label = '') {
  await start(minutes, label);
  show(timer()?.id ?? '');
}

/** Ends it, and says what came of it. */
async function finish(t: Running): Promise<string> {
  const day = today(), goal = targetOn(targets(), day), before = perDay(focuses()).get(day) ?? 0;
  await stop();
  const f = focuses().find((x) => x.id === t.id), after = perDay(focuses()).get(day) ?? 0;
  return f ? `${f.minutes} min saved${before < goal && after >= goal ? `, +${XP} XP` : ''}` : 'Under a minute, so not saved';
}

/** Keeps the timer going on every page. Full screen where it was started, and a small button elsewhere. */
export function Timer({ say }: { say: (text: string) => void }) {
  useStore();
  const t = timer();
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const ending = useRef('');
  useEffect(() => {
    if (!t) return;
    const check = () => {
      tick();
      if (!over(t, Date.now()) || ending.current === t.id) return;
      ending.current = t.id;
      void finish(t).then((text) => say(`Time is up. ${text}`));
    };
    check();
    const id = setInterval(check, 250);
    return () => clearInterval(id);
  }, [t]);
  if (!t) return null;
  const face = clock(left(t, Date.now()));
  if (t.id !== shown) return <button className="focus-chip" onClick={() => show(t.id)}>{t.pausedAt ? 'Paused' : 'Focus'} <b>{face}</b></button>;
  return <Full key={t.id} t={t} face={face} say={say} />;
}

function Full({ t, face, say }: { t: Running; face: string; say: (text: string) => void }) {
  const box = useRef<HTMLDialogElement>(null), busy = useRef(false), finishing = useRef<HTMLButtonElement>(null);
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => { if (!box.current!.open) { box.current!.showModal(); finishing.current?.focus(); } }, []);
  const end = async () => {
    if (busy.current) return;
    busy.current = true;
    say(await finish(t));
  };
  const note = (e: FormEvent) => { e.preventDefault(); void distracted(t, why ?? ''); setWhy(null); };
  const spent = focused(t, Date.now()), n = t.distractions.length;
  return (
    <dialog ref={box} className="focus-full" aria-label="Focus timer" onCancel={(e) => { e.preventDefault(); if (why !== null) setWhy(null); else void end(); }}>
      <div className="focus-in">
        <p>{t.label || 'One thing at a time'}</p>
        <div className="focus-clock" role="timer">{face}</div>
        <div className="bar"><div style={{ width: `${(spent / (t.planned * 60_000)) * 100}%`, background: 'var(--warm)' }} /></div>
        <div className="row wrap">
          {LENGTHS.map((m) => <button key={m} className="quiet" aria-pressed={t.planned === m} disabled={m * 60_000 <= spent} onClick={() => void extend(t, m - t.planned)}>{m} min</button>)}
          <button className="quiet" onClick={() => void extend(t, 5)}>Add 5 min</button>
          <button className="quiet" onClick={() => void (t.pausedAt ? resumeTimer(t) : pauseTimer(t))}>{t.pausedAt ? 'Resume' : 'Pause'}</button>
        </div>
        {why === null ? (
          <div className="row wrap"><button className="quiet" onClick={() => setWhy('')}>Something distracted me</button><button className="primary" ref={finishing} onClick={() => void end()}>Finish</button></div>
        ) : (
          <form className="row" onSubmit={note}><input autoFocus className="grow" aria-label="What distracted you" placeholder="What was it? You can leave this empty" maxLength={60} value={why} onChange={(e) => setWhy(e.target.value)} /><button className="primary">Save</button></form>
        )}
        <p className="muted small" role="status">{n ? `Noted. ${n} ${n === 1 ? 'distraction' : 'distractions'} this time.` : '\u00a0'}</p>
      </div>
    </dialog>
  );
}
