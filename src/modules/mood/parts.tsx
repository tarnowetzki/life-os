import { useState, type FormEvent } from 'react';
import { shortDay, WEEKDAYS, type Day } from '../../core/dates';
import { settings } from '../../core/settings';
import { Remove } from '../../ui/parts';
import { days as trainedDays } from '../gym/data';
import { nights } from '../sleep/data';
import { long, slept } from '../sleep/logic';
import { lateSleep, usual } from './caffeine';
import { checkInOf, checkIns, drinks, levels, removeCheckIn, saveCheckIn } from './data';
import { addTag, calendar, choices, COLOURS, ENERGY, MOODS, onGoodDays, points, STRESS, together, type Range } from './logic';
import './mood.css';

export const dayName = (day: Day, now: Day) => (day === now ? 'How was today?' : `How was ${shortDay(day)}?`);

export function Face({ mood, size, on = true }: { mood: number; size: number; on?: boolean }) {
  const colour = on ? COLOURS[mood - 1] : '#54757b', bend = [-7, -4, 0, 5, 8][mood - 1];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill={on ? colour : 'none'} stroke={colour} strokeWidth="2.5" />
      <g stroke={on ? '#06201f' : colour} fill="none" strokeWidth="3" strokeLinecap="round">
        <path d="M17 18V21M31 18V21" /><path d={`M15 ${31 - bend / 2}Q24 ${31 + bend} 33 ${31 - bend / 2}`} />
      </g>
    </svg>
  );
}

/** Without a value every face is in colour, as an invitation. */
export const Faces = ({ value, onPick }: { value?: number; onPick: (mood: number) => void }) => (
  <div className="faces" role="group" aria-label="Mood">
    {MOODS.map((name, i) => (
      <button type="button" key={name} aria-pressed={value === i + 1} className={!value || value === i + 1 ? 'lit' : ''} onClick={() => onPick(i + 1)}>
        <Face mood={i + 1} size={50} on={!value || value === i + 1} /><span>{name}</span>
      </button>
    ))}
  </div>
);

export function Scale({ name, words, ends, value, colour, onPick }: { name: string; words: string[]; ends: [string, string]; value: number; colour: string; onPick: (n: number) => void }) {
  return (
    <div className="scale">
      <div><b>{name}</b><small>{value ? words[value - 1] : 'Pick one'}</small></div>
      <div className="boxes" role="group" aria-label={name}>
        {words.map((w, i) => <button type="button" key={w} aria-label={`${name}: ${w}`} aria-pressed={value === i + 1} style={i < value ? { background: colour } : undefined} onClick={() => onPick(i + 1)} />)}
      </div>
      <div><small>{ends[0]}</small><small>{ends[1]}</small></div>
    </div>
  );
}

/** Fills in or changes one day. Give it a new `key` for another day. */
export function MoodForm({ day, now, first, brief, pick, done }: { day: Day; now: Day; first?: number; /** Only shows the faces until one is picked. */ brief?: boolean; pick: (day: Day) => void; done?: () => void }) {
  const saved = checkInOf(day);
  const [f, setF] = useState(() => ({ mood: 0, energy: 0, stress: 0, tags: [] as string[], note: '', ...saved, ...(first && { mood: first }) }));
  const [own, setOwn] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [sure, setSure] = useState(false);
  const known = choices(checkIns(), now, f.tags);
  const note = f.note.trim();
  // Until something is picked here, it follows what was logged during the day.
  const energy = f.energy || usual(levels(), day);
  const ready = !!(f.mood && energy && f.stress);
  const same = saved && saved.mood === f.mood && saved.energy === energy && saved.stress === f.stress && saved.note === note && saved.tags.join('|') === f.tags.join('|');
  const flip = (t: string) => setF({ ...f, tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] });
  const add = () => {
    const t = addTag(own ?? '', known);
    if (t && !f.tags.includes(t)) setF({ ...f, tags: [...f.tags, t] });
    setOwn(null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    // Something typed but not added yet still counts.
    const t = own === null ? null : addTag(own, known);
    void saveCheckIn({ ...f, energy, day, note, tags: t && !f.tags.includes(t) ? [...f.tags, t] : f.tags });
    done?.();
  };
  return (
    <form className="mood-form" onSubmit={submit}>
      <Faces value={f.mood || undefined} onPick={(mood) => setF({ ...f, mood })} />
      {brief && !f.mood ? <small>{energy ? 'Your energy is filled in from the day. ' : ''}Tap a face to fill in the rest.</small> : <>
      <Scale name="Energy" words={ENERGY} ends={['Empty', 'Full']} value={energy} colour="#74c8ff" onPick={(energy) => setF({ ...f, energy })} />
      <Scale name="Stress" words={STRESS} ends={['Calm', 'Too much']} value={f.stress} colour="#b3adff" onPick={(stress) => setF({ ...f, stress })} />
      <div className="field">
        <small id="part">What played a part? You can skip this</small>
        <div className="tags" role="group" aria-labelledby="part">
          {known.map((t) => <button type="button" key={t} aria-pressed={f.tags.includes(t)} onClick={() => flip(t)}>{t}</button>)}
          {own === null ? <button type="button" className="link" onClick={() => setOwn('')}>+ Your own</button> : (
            <span className="own">
              <input autoFocus aria-label="Your own" maxLength={24} value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
              <button type="button" className="quiet" onClick={add}>Add</button>
            </span>
          )}
        </div>
      </div>
      <textarea aria-label="Note" rows={2} maxLength={2000} placeholder="A note, if you like" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      <button className="primary save" disabled={!ready || (same && !own)}>{same && !own ? 'Saved' : 'Save'}</button>
      </>}
      <div className="night-foot">
        {other ? (
          <label className="grow">Which day?
            <input type="date" max={now} defaultValue={day} onChange={(e) => e.target.value && e.target.value <= now && pick(e.target.value)} />
          </label>
        ) : <button type="button" className="link" onClick={() => setOther(true)}>Another day</button>}
        {saved && <Remove sure={sure} ask={() => setSure(true)} go={() => { void removeCheckIn(day); done?.(); }} text="its XP" />}
      </div>
    </form>
  );
}

export function Calendar({ now, picked, pick }: { now: Day; picked?: Day; pick: (day: Day) => void }) {
  return (
    <div className="calendar">
      {WEEKDAYS.map((d) => <small key={d} aria-hidden="true">{d.charAt(0)}</small>)}
      {calendar(checkIns(), now).map((c) => (
        <button key={c.day} aria-label={c.text} title={c.text} className={c.day === (picked ?? now) ? 'now' : ''} style={c.mood ? { background: COLOURS[c.mood - 1], color: 'var(--ink)' } : undefined} onClick={() => pick(c.day)}>{Number(c.day.slice(8))}</button>
      ))}
    </div>
  );
}

/** Mood as coloured dots and energy as a dotted line. Days that weren't filled in leave a gap. */
export function Chart({ now, range, pick, width: W, height: H }: { now: Day; range: Range; pick: (day: Day) => void; width: number; height: number }) {
  const [over, setOver] = useState<number | null>(null);
  const all = points(checkIns(), now, range);
  const L = 34, T = 12, B = H - 34, slot = (W - L) / all.length;
  const x = (i: number) => L + (i + 0.5) * slot, y = (v: number) => T + ((5 - v) / 4) * (B - T);
  const line = (of: 'mood' | 'energy') => all.map((p, i) => (p[of] === undefined ? '' : `${all[i - 1]?.[of] === undefined ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p[of]).toFixed(1)}`)).join('');
  const r = range === 'month' ? 5.5 : 7;
  return (
    <>
      <svg className="line-chart moods" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={all.filter((p) => p.mood !== undefined).map((p) => p.text).join('. ') || 'No days yet'}>
        {[1, 3, 5].map((v) => <g key={v}><line className="gridline" x1={L} x2={W} y1={y(v)} y2={y(v)} /><svg x="0" y={y(v) - 10} width="20" height="20"><Face mood={v} size={20} /></svg></g>)}
        <path className="mood-energy" d={line('energy')} /><path className="mood-line" d={line('mood')} />
        {all.map((p, i) => (
          <g key={p.key} className={p.day ? 'night-slot' : undefined} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} onClick={() => p.day && pick(p.day)}>
            <rect x={L + i * slot} y="0" width={slot} height={H} fill="transparent" />
            {p.energy !== undefined && <circle cx={x(i)} cy={y(p.energy)} r={r - 3} fill="#74c8ff" />}
            {p.mood !== undefined && <circle cx={x(i)} cy={y(p.mood)} r={over === i ? r + 2 : r} fill={COLOURS[Math.round(p.mood) - 1]} />}
            {p.label && <text x={i === all.length - 1 ? Math.min(x(i), W - 19) : x(i)} y={H - 6} textAnchor="middle">{range === 'year' && W < 500 && i % 2 === 0 ? '' : p.label}</text>}
          </g>
        ))}
      </svg>
      <div className="chart-foot"><span className={over === null ? 'muted' : ''}>{over === null || !all[over] ? 'Coloured dots are your mood, the blue line is your energy.' : all[over].text}</span></div>
    </>
  );
}

export function Together() {
  const all = checkIns();
  const sleepOn = settings.moduleOn('sleep'), gymOn = settings.moduleOn('gym');
  const pairs = [...(sleepOn ? [lateSleep(drinks(), levels(), nights().map((n) => ({ ...n, slept: slept(n) })))].filter((p) => !!p) : []), ...together(all, sleepOn ? new Map(nights().map((n) => [n.day, slept(n)])) : null, gymOn ? new Set(trainedDays().keys()) : null)];
  const good = onGoodDays(all);
  if (!pairs.length && !good.length) {
    return <p className="muted">{sleepOn || gymOn ? `Fill in a few weeks, and this compares your days with your ${[sleepOn && 'sleep', gymOn && 'training'].filter(Boolean).join(' and ')}.` : 'Fill in a few weeks, and this shows what your good days have in common.'}</p>;
  }
  return (
    <div className="together">
      {pairs.map((p) => (
        <div key={p.title}>
          <b>{p.title}</b>
          {p.sides.map((s, i) => <div className="side-by" key={s.name}><span>{s.name}</span><i><u style={{ width: `${Math.min(100, p.time ? s.value / 6 : s.value * 20)}%`, background: i ? '#3c6168' : p.time ? '#ffbf96' : p.title.startsWith('Energy') ? '#74c8ff' : 'var(--accent)' }} /></i><em>{p.time ? long(Math.round(s.value)).replace(' min', '') : s.value.toFixed(1)}</em></div>)}
        </div>
      ))}
      {good.length > 0 && <div><b>Most often on good days</b><p>{good.join(', ')}</p></div>}
      <small>{pairs.some((p) => !p.time) && 'Mood and energy are out of 5. '}This shows what goes together, not what causes what.</small>
    </div>
  );
}
