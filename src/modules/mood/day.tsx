import { useState, type FormEvent, type ReactNode } from 'react';
import type { Day } from '../../core/dates';
import { settings } from '../../core/settings';
import { num, Remove, Stepper } from '../../ui/parts';
import { goals } from '../sleep/data';
import { goalOn, isTime } from '../sleep/logic';
import { Time } from '../sleep/parts';
import { DAY_LIMIT, hour, inOrder, left, menu, span, total } from './caffeine';
import { drinks, levels, removeEntry, saveDrink, saveLevel } from './data';
import { ENERGY } from './logic';
import { Scale } from './parts';

const ORANGE = '#ffc06a', BLUE = '#6fd6ff';
const clockNow = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const startTime = (day: Day, now: Day) => (day === now ? clockNow() : '12:00');
const possible = (time: string, day: Day, now: Day) => isTime(time) && (day < now || time <= clockNow());

export const Cup = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9H17V15A5 5 0 0 1 12 20H9A5 5 0 0 1 4 15ZM17 10H18.5A2.5 2.5 0 0 1 18.5 15.5H17M8 3V5.5M12.5 3V5.5" /></svg>
);
export const Bolt = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={BLUE} strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M13 2.5L5 13.5H11L10 21.5L19 10H12.5Z" /></svg>
);

interface Form {
  day: Day;
  now: Day;
  /** The entry to change. Without it, a new one is added. */
  id?: string;
  done?: () => void;
}
const Late = ({ show }: { show: boolean }) => (show ? <p className="muted small">That time is still to come.</p> : null);

export function CaffeineForm({ day, now, id, done }: Form) {
  const saved = drinks().find((d) => d.id === id);
  const [f, setF] = useState(() => (saved ? { name: saved.name, mg: String(saved.mg), time: saved.time } : null));
  const [own, setOwn] = useState(false);
  const [sure, setSure] = useState(false);
  const list = menu(drinks(), now);
  const pick = (name: string, mg: string) => setF({ name, mg, time: f?.time ?? startTime(day, now) });
  const name = f?.name.trim().replace(/\s+/g, ' ') ?? '';
  const mg = Math.round(num(f?.mg ?? ''));
  const ready = !!f && !!name && mg > 0 && mg < 1000 && possible(f.time, day, now);
  const close = () => { setF(null); setOwn(false); done?.(); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    // The same drink in other letters is still the same drink.
    const known = list.find((d) => d.name.toLowerCase() === name.toLowerCase())?.name ?? name;
    void saveDrink({ day, time: f.time, name: known, mg }, id);
    close();
  };
  return (
    <form className="mood-form" onSubmit={submit}>
      <div className="drinks" role="group" aria-label="Drinks">
        {list.map((d) => <button type="button" key={d.name} aria-pressed={!own && f?.name === d.name} onClick={() => { setOwn(false); pick(d.name, String(d.mg)); }}><b>{d.name}</b><small>{d.mg} mg</small></button>)}
      </div>
      {own ? <label>What was it?<input autoFocus maxLength={30} value={f?.name ?? ''} onChange={(e) => f && setF({ ...f, name: e.target.value })} /></label>
        : <button type="button" className="link else" onClick={() => { setOwn(true); pick('', ''); }}>+ Something else</button>}
      {f && (
        <>
          <div className="pair">
            <div className="field"><small>How many mg</small><Stepper label="mg of caffeine" value={f.mg} step={10} whole onChange={(v) => setF({ ...f, mg: v })} /></div>
            <Time label="When" value={f.time} onChange={(time) => setF({ ...f, time })} />
          </div>
          <Late show={isTime(f.time) && !possible(f.time, day, now)} />
          <div className="form-foot">
            <button className="primary grow" disabled={!ready}>{saved ? 'Save' : `Add${name ? ` ${name.charAt(0).toLowerCase()}${name.slice(1)}` : ''}`}</button>
            {saved ? <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeEntry('caffeine', id!); close(); }} text="its caffeine" /> : !done && <button type="button" className="quiet" onClick={close}>Cancel</button>}
          </div>
        </>
      )}
    </form>
  );
}

export function EnergyForm({ day, now, id, done }: Form) {
  const saved = levels().find((l) => l.id === id);
  const [f, setF] = useState(() => (saved ? { energy: saved.energy, time: saved.time } : { energy: 0, time: '' }));
  const [sure, setSure] = useState(false);
  const ready = !!f.energy && possible(f.time, day, now);
  const close = () => { setF({ energy: 0, time: '' }); done?.(); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void saveLevel({ day, time: f.time, energy: f.energy }, id);
    close();
  };
  return (
    <form className="mood-form" onSubmit={submit}>
      <Scale name={saved || day !== now ? 'How much energy did you have?' : 'How much energy do you have now?'} words={ENERGY} ends={['Empty', 'Full']} value={f.energy} colour={BLUE} onPick={(energy) => setF({ energy, time: f.time || startTime(day, now) })} />
      {f.energy > 0 && (
        <>
          <Time label="When" value={f.time} onChange={(time) => setF({ ...f, time })} />
          <Late show={isTime(f.time) && !possible(f.time, day, now)} />
          <div className="form-foot">
            <button className="primary grow" disabled={!ready}>{isTime(f.time) ? `Save for ${f.time}` : 'Save'}</button>
            {saved ? <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeEntry('energy', id!); close(); }} text="its energy" /> : !done && <button type="button" className="quiet" onClick={close}>Cancel</button>}
          </div>
        </>
      )}
    </form>
  );
}

export interface Logging {
  kind: 'caffeine' | 'energy';
  day: Day;
  id?: string;
}

/** Two big buttons that also say where the day stands. */
export function Quick({ day, open }: { day: Day; open: (l: Logging) => void }) {
  const mg = total(drinks(), day);
  const last = inOrder(levels().filter((l) => l.day === day)).at(-1);
  const one = (kind: Logging['kind'], icon: ReactNode, name: string, note: string) => (
    <button onClick={() => open({ kind, day })}>{icon}<span><b>{name}</b><small>{note}</small></span></button>
  );
  return (
    <div className="quick-two">
      {one('caffeine', <Cup size={26} />, 'Caffeine', mg ? `${mg} mg so far` : 'None yet')}
      {one('energy', <Bolt size={26} />, 'Energy', last ? `${ENERGY[last.energy - 1].replace(' of energy', '')} at ${last.time}` : 'Not filled in')}
    </div>
  );
}

export function DayList({ day, open }: { day: Day; open: (l: Logging) => void }) {
  const rows = inOrder([
    ...drinks().filter((d) => d.day === day).map((d) => ({ kind: 'caffeine' as const, id: d.id, time: d.time, name: d.name, value: `${d.mg} mg` })),
    ...levels().filter((l) => l.day === day).map((l) => ({ kind: 'energy' as const, id: l.id, time: l.time, name: ENERGY[l.energy - 1], value: `${l.energy} of 5` })),
  ]);
  const mg = total(drinks(), day);
  return (
    <div className="day-list">
      {!rows.length && <p className="muted">Nothing logged on this day.</p>}
      {rows.map((r) => (
        <button key={r.id} onClick={() => open({ kind: r.kind, day, id: r.id })}><span>{r.time}</span>{r.kind === 'caffeine' ? <Cup size={22} /> : <Bolt size={22} />}<b>{r.name}</b><em>{r.value}</em></button>
      ))}
      {mg > DAY_LIMIT && <small>{mg} mg is more than the {DAY_LIMIT} mg a day that EFSA, the EU's food safety agency, considers safe for most healthy adults.</small>}
    </div>
  );
}

/** Energy through the day, on top of roughly how much caffeine is still in the body. */
export function DayChart({ day, width: W, height: H }: { day: Day; width: number; height: number }) {
  const all = drinks(), mine = inOrder(all.filter((d) => d.day === day)), energy = inOrder(levels().filter((l) => l.day === day));
  const bedtime = settings.moduleOn('sleep') ? goalOn(goals(), day).bedtime : null;
  const { from, to, bed, lines } = span([...mine, ...energy], bedtime);
  const curve = Array.from({ length: (to - from) / 5 + 1 }, (_, i) => ({ m: from + i * 5, mg: left(all, day, from + i * 5) }));
  const most = Math.max(200, Math.ceil(Math.max(...curve.map((p) => p.mg)) / 100) * 100);
  const L = 22, R = W - 36, T = 12, B = H - 28;
  const x = (m: number) => L + ((m - from) / (to - from)) * (R - L);
  const y = (v: number) => T + ((5 - v) / 4) * (B - T - 12), c = (mg: number) => B - (mg / most) * (B - T);
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const line = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.m).toFixed(1)} ${c(p.mg).toFixed(1)}`).join('');
  const atBed = bed === null ? 0 : Math.round(left(all, day, bed) / 5) * 5;
  const any = curve.some((p) => p.mg >= 1);
  const text = [...energy.map((l) => `${l.time}, energy ${l.energy} of 5`), ...mine.map((d) => `${d.time}, ${d.name}, ${d.mg} mg`)].join('. ');
  return (
    <>
      <svg className="line-chart day-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={text || 'Nothing logged on this day'}>
        {[1, 3, 5].map((v) => <g key={v}><line className="gridline" x1={L} x2={R} y1={y(v)} y2={y(v)} /><text x="2" y={y(v) + 4}>{v}</text></g>)}
        {any && [most / 2, most].map((m) => <text key={m} x={W} y={c(m) + 4} textAnchor="end" style={{ fill: ORANGE }}>{m}</text>)}
        {any && <><path d={`${line}L${x(to)} ${B}L${x(from)} ${B}Z`} fill={ORANGE} opacity="0.2" /><path d={line} fill="none" stroke={ORANGE} strokeWidth="2" /></>}
        {mine.map((d) => <line key={d.id} x1={x(mins(d.time))} x2={x(mins(d.time))} y1={B - 9} y2={B} stroke={ORANGE} strokeWidth="4" strokeLinecap="round" />)}
        {bed !== null && <><line x1={x(bed)} x2={x(bed)} y1={T} y2={B} stroke="#c3a2ff" strokeDasharray="4 5" /><text x={x(bed) - 6} y={T + 8} textAnchor="end" style={{ fill: '#c3a2ff' }}>Bedtime</text></>}
        <path d={energy.map((l, i) => `${i ? 'L' : 'M'}${x(mins(l.time))} ${y(l.energy)}`).join('')} fill="none" stroke={BLUE} strokeWidth="2.2" strokeLinejoin="round" />
        {energy.map((l) => <circle key={l.id} cx={x(mins(l.time))} cy={y(l.energy)} r="6" fill={BLUE} />)}
        {lines.filter((_, i) => W > 500 || to - from <= 1080 || i % 2 === 0).map((m) => <text key={m} x={Math.min(x(m), W - 20)} y={H - 6} textAnchor="middle">{hour(m)}</text>)}
      </svg>
      <small><b style={{ color: BLUE }}>Blue</b> is your energy, <b style={{ color: ORANGE }}>orange</b> roughly how many mg of caffeine are still in you.{any && bedtime !== null && ` At your bedtime, ${bedtime}, that is about ${atBed} mg.`}</small>
    </>
  );
}
