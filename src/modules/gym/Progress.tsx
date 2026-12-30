import { useState, type MouseEvent } from 'react';
import { weightOn } from '../../core/body';
import { addDays, daysBetween, monthName, shortDay, type Day } from '../../core/dates';
import { RANKS } from '../../core/ranks';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { Panel, RankBadge } from '../../ui/parts';
import * as data from './data';
import {
  advise, cap, count, estimate, f1, kgText, ladder, liftRank, listing, nextText, RANKED, setsText, setText, STEPS, trend, unitOf, unlockGrid, withUnit,
  type Exercise, type LiftRank, type Past, type Range, type Step, type Unit,
} from './logic';
import { Segments, Trend } from './parts';

const RANGES = [{ id: 84, name: '12 weeks' }, { id: 182, name: '6 months' }];
const VIEWS = [
  { id: 'climb', name: 'Climb', ask: 'Am I getting stronger?' },
  { id: 'sets', name: 'Every set', ask: 'What did I actually do?' },
  { id: 'grid', name: 'Unlock grid', ask: 'What can I beat next?' },
] as const;
export type View = (typeof VIEWS)[number]['id'];
const BEST: Record<Unit, string> = { kg: 'Estimated max', reps: 'Most reps', seconds: 'Longest hold' };
const signed = (n: number, u: Unit) => `${n < 0 ? '−' : '+'}${withUnit(Math.abs(n), u)}`;
const said = (day: Day, now: Day) => (day === now ? 'Today' : shortDay(day));

export function Progress({ exercise, onExercise, view, onView }: { exercise: string | null; onExercise: (id: string) => void; view: View; onView: (v: View) => void }) {
  useStore();
  const now = useToday();
  const [days, setDays] = useState(182);
  const split = data.split();
  const planned = split.workouts.map((w) => ({ name: w.name, ids: w.exercises.map((p) => p.exercise).filter((id) => data.find(id)) }));
  const inSplit = new Set(planned.flatMap((g) => g.ids));
  const lastTrained = data.sessions().at(-1)?.exercises[0]?.exercise;
  const id = [exercise, lastTrained, ...inSplit].find((x) => x && data.find(x)) ?? RANKED[0];
  const others = [...new Set([...data.trainedExercises(), id])].filter((x) => !inSplit.has(x));
  const groups = [...planned, { name: 'Not in your split', ids: others }].filter((g) => g.ids.length);

  const e = data.find(id)!;
  const kg = weightOn(now);
  const unit = unitOf(e, kg);
  const range = data.rangeFor(id);
  const all = data.history(id);
  const from = addDays(now, -days);
  const past = all.filter((p) => p.day >= from);
  const table = data.table();
  const best = Math.max(0, ...all.map((p) => p.best));
  const rank = all.length && kg && table && RANKED.includes(id) ? liftRank(id, best, kg, table) : null;
  const label = trend(all, range, unit, now);
  const step = STEPS.reduce((a, s, i) => (Math.abs(s - e.step) < Math.abs(STEPS[a] - e.step) ? i : a), 0);

  return (
    <>
      <aside className="gym-list">
        <Panel>
          {groups.map((g) => (
            <div key={g.name}>
              <h3>{g.name}</h3>
              {g.ids.map((x) => <Line key={x} id={x} on={x === id} from={from} now={now} pick={() => onExercise(x)} />)}
            </div>
          ))}
          <small className="pad">Change in your best over {days === 182 ? '6 months' : '12 weeks'}.</small>
        </Panel>
      </aside>
      <div className="gym-main">
        <div className="gym-title">
          <div className="row">
            {rank && <RankBadge metal={RANKS[rank.now.rank]} size={60} />}
            <div>
              <h2 className="page-title">{e.name}</h2>
              <span className="muted">{rank ? `${rank.now.name}${rank.next ? `, ${f1(rank.toNext)} kg to ${rank.next.name}` : ''}` : `${cap(e.main)}${e.helpers.length ? `, with help from ${listing(e.helpers)}` : ''}`}</span>
            </div>
          </div>
          <Segments label="Time range" options={RANGES} value={days} onPick={setDays} />
        </div>
        {all.length > 0 && (
          <Panel className="verdict">
            <div className="grow">
              <div className="row wrap"><Trend label={label.label} /><span className="muted">{label.why}</span></div>
              <div>{nextText(advise(all, range, e), range, e)}</div>
            </div>
            <div className="row">
              <span className="muted">Weight goes up by</span>
              <button className="icon" aria-label="Smaller step" disabled={!step} onClick={() => void data.setStep(id, STEPS[step - 1])}>−</button>
              <b>{kgText(e.step)} kg</b>
              <button className="icon" aria-label="Bigger step" disabled={step === STEPS.length - 1} onClick={() => void data.setStep(id, STEPS[step + 1])}>+</button>
            </div>
          </Panel>
        )}
        <div className="cards">
          {VIEWS.map((v) => (
            <button key={v.id} className="card" aria-pressed={v.id === view} onClick={() => onView(v.id)}><Icon view={v.id} /><span><b>{v.name}</b><small>{v.ask}</small></span></button>
          ))}
        </div>
        <Panel>
          {!past.length ? (
            <p className="nothing">{all.length ? `No ${e.name.toLowerCase()} in this time. Try 6 months.` : `Nothing logged for ${e.name.toLowerCase()} yet. Your first session starts the graph.`}</p>
          ) : view === 'climb' ? (
            <Climb past={past} all={all} e={e} unit={unit} days={days} now={now} rank={rank} steps={rank && table && kg ? ladder(id, table).map((s) => ({ ...s, at: s.at * kg })) : []} />
          ) : view === 'sets' ? (
            <Sets past={past} e={e} unit={unit} now={now} />
          ) : (
            <Grid all={all} e={e} range={range} bodyWeight={kg} now={now} />
          )}
        </Panel>
        {past.length > 0 && <Numbers past={past} all={all} e={e} unit={unit} bodyWeight={kg} days={days} now={now} />}
      </div>
    </>
  );
}

function Line({ id, on, from, now, pick }: { id: string; on: boolean; from: Day; now: Day; pick: () => void }) {
  const e = data.find(id)!;
  const unit = unitOf(e, weightOn(now));
  const all = data.history(id);
  const n = all.filter((p) => p.day >= from).map((p) => p.best);
  const [low, high] = [Math.min(...n), Math.max(...n)];
  const line = n.map((v, i) => `${i ? 'L' : 'M'}${3 + (i / (n.length - 1)) * 72} ${23 - ((v - low) / (high - low || 1)) * 20}`).join('');
  return (
    <button className="line-row" aria-pressed={on} onClick={pick}>
      <span><b>{e.name}</b><Trend label={trend(all, data.rangeFor(id), unit, now).label} /></span>
      <svg viewBox="0 0 78 26" aria-hidden="true">{n.length > 1 && <path d={line} className="live-line" />}</svg>
      <span>{n.length > 1 ? signed(n.at(-1)! - n[0], unit) : 'New'}</span>
    </button>
  );
}

const W = 900, FLOOR = 354;
/** Which session the pointer is closest to. */
const nearest = (e: MouseEvent, xs: number[]) => {
  const r = e.currentTarget.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * W;
  return xs.reduce((a, v, i) => (Math.abs(v - x) < Math.abs(xs[a] - x) ? i : a), 0);
};
function Tip({ x, y, past, e, unit, now }: { x: number; y: number; past: Past; e: Exercise; unit: Unit; now: Day }) {
  return (
    <div className="tip" style={{ left: `${(x / W) * 100}%`, top: `${(y / 390) * 100}%`, transform: x > 620 ? 'translate(calc(-100% - 14px), -50%)' : 'translate(14px, -50%)' }}>
      <b>{said(past.day, now)}: {withUnit(past.best, unit)}{unit === 'kg' ? ' estimated max' : ''}</b><small>{setsText(past.sets, e)}</small>
    </div>
  );
}
const describe = (past: Past[], e: Exercise, unit: Unit) => `${e.name}, ${count(past.length, 'session')}. ${BEST[unit]} went from ${withUnit(past[0].best, unit)} to ${withUnit(past.at(-1)!.best, unit)}.`;

function Climb({ past, all, e, unit, days, now, rank, steps }: { past: Past[]; all: Past[]; e: Exercise; unit: Unit; days: number; now: Day; rank: LiftRank | null; steps: Step[] }) {
  const [hot, setHot] = useState<number | null>(null);
  const n = past.map((p) => p.best);
  const [min, max] = [Math.min(...n), Math.max(...n)];
  // The next rank is only drawn when it is close enough not to flatten the line.
  const target = rank?.next && steps.find((s) => s.name === rank.next!.name);
  const goal = target && target.at - max < (max - min) * 0.6 + 3 ? target : null;
  const pad = Math.min(3, Math.max(1, max * 0.05));
  const size = [1, 2, 5, 10, 20, 50].find((s) => (Math.max(max, goal?.at ?? 0) - min + 2 * pad) / s <= 6) ?? 100;
  const low = Math.max(0, Math.floor((min - pad) / size) * size);
  const high = Math.ceil((Math.max(max, goal?.at ?? 0) + pad) / size) * size;
  const x = (day: Day) => 58 + (1 - daysBetween(day, now) / days) * 820;
  const y = (v: number) => FLOOR - ((v - low) / (high - low)) * 340;
  const xs = past.map((p) => x(p.day));
  const ticks = Array.from({ length: Math.round((high - low) / size) + 1 }, (_, i) => low + i * size);
  const months = Array.from({ length: days + 1 }, (_, i) => addDays(now, i - days)).filter((d) => d.endsWith('-01'));
  const bands = RANKS.flatMap((r, i) => {
    const start = steps.find((s) => s.rank === i);
    if (!start) return [];
    const a = Math.max(low, start.at);
    const b = Math.min(high, steps.find((s) => s.rank === i + 1)?.at ?? Infinity);
    return b > a ? [{ ...r, top: y(b), height: y(a) - y(b) }] : [];
  });
  let record = Math.max(0, ...all.slice(0, all.length - past.length).map((p) => p.best));
  const records = past.flatMap((p, i) => {
    if (p.best <= record + 0.01) return [];
    const first = !record;
    record = p.best;
    return first ? [] : [i];
  });
  const line = n.map((v, i) => `${i ? 'L' : 'M'}${xs[i]} ${y(v)}`).join('');
  return (
    <>
      <div className="plot" onMouseMove={(ev) => setHot(nearest(ev, xs))} onMouseLeave={() => setHot(null)}>
        <svg viewBox="0 0 900 390" role="img" aria-label={describe(past, e, unit)}>
          <defs><linearGradient id="climb-wash" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3f7dff" stopOpacity=".3" /><stop offset="1" stopColor="#3f7dff" stopOpacity="0" /></linearGradient></defs>
          {bands.map((b) => (
            <g key={b.name}>
              <rect x="48" y={b.top} width="840" height={b.height} fill={b.mid} opacity=".09" />
              {b.height > 24 && <text x="60" y={b.top + 20} className="band" style={{ fill: b.light }}>{b.name}</text>}
            </g>
          ))}
          {ticks.map((t) => <g key={t}><path d={`M48 ${y(t)}H888`} className="gridline" /><text x="40" y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {months.map((d) => <text key={d} x={x(d)} y="382">{monthName(d)}</text>)}
          {goal && <><path d={`M48 ${y(goal.at)}H888`} className="goal" /><text x="884" y={y(goal.at) - 7} textAnchor="end" className="strong">{goal.name} at {f1(goal.at)} kg</text></>}
          {past.length > 1 && <path d={`${line}L${xs.at(-1)} ${FLOOR}L${xs[0]} ${FLOOR}Z`} fill="url(#climb-wash)" />}
          <path d={line} className="climb-line" />
          {past.length === 1 && <circle cx={xs[0]} cy={y(n[0])} r="5" fill="#5a93ff" />}
          {records.map((i) => <path key={i} d={`M${xs[i]} ${y(n[i]) - 7}l7 7l-7 7l-7 -7Z`} className="record" />)}
          {hot !== null && past[hot] && <><path d={`M${xs[hot]} 14V${FLOOR}`} className="cross" /><circle cx={xs[hot]} cy={y(n[hot])} r="6" className="record" /></>}
        </svg>
        {hot !== null && past[hot] && <Tip x={xs[hot]} y={y(n[hot])} past={past[hot]} e={e} unit={unit} now={now} />}
      </div>
      <div className="notes"><span><b className="bright">◆</b> New best</span><span>{unit === 'kg' ? 'Each point is the most you could probably lift once, in kg, worked out from your best set that day.' : `Each point is your ${unit === 'reps' ? 'most reps in one set' : 'longest hold in seconds'} that day.`}</span></div>
    </>
  );
}

/** From dark to bright as the weight goes up. */
function glow(t: number) {
  const c = [[40, 96, 95], [63, 157, 144], [201, 255, 242]];
  const k = t < 0.5 ? 0 : 1;
  const u = t < 0.5 ? t * 2 : t * 2 - 1;
  return `rgb(${c[k].map((v, j) => Math.round(v + (c[k + 1][j] - v) * u)).join(',')})`;
}

function Sets({ past, e, unit, now }: { past: Past[]; e: Exercise; unit: Unit; now: Day }) {
  const [hot, setHot] = useState<number | null>(null);
  const totals = past.map((p) => p.sets.reduce((n, s) => n + s.reps, 0));
  const highest = Math.max(...totals);
  const size = [5, 10, 20, 50, 100, 200, 500].find((s) => highest / s <= 6) ?? 1000;
  const top = Math.ceil((highest + 1) / size) * size;
  const slot = 830 / Math.max(past.length, 8);
  const width = Math.min(24, slot - 3);
  const x = (i: number) => 52 + (i + 0.5) * slot;
  const y = (n: number) => FLOOR - (n / top) * 318;
  const kgs = past.flatMap((p) => p.sets.map((s) => s.kg));
  const [light, heavy] = [Math.min(...kgs), Math.max(...kgs)];
  const word = e.type === 'time' ? 'Seconds' : 'Reps';
  let shownAt = -99;
  let before: number | null = null;
  const weights = past.flatMap((p, i) => {
    const kg = Math.max(...p.sets.map((s) => s.kg));
    const changed = kg !== before && x(i) - shownAt > 54;
    before = kg;
    if (!changed || !heavy) return [];
    shownAt = x(i);
    return [{ x: x(i) - width / 2, text: `${kgText(kg)} kg` }];
  });
  let monthAt = -99;
  const months = past.flatMap((p, i) => {
    if ((i && monthName(p.day) === monthName(past[i - 1].day)) || x(i) - monthAt < 34) return [];
    monthAt = x(i);
    return [{ x: x(i) - width / 2, text: monthName(p.day) }];
  });
  return (
    <>
      <div className="plot" onMouseMove={(ev) => setHot(nearest(ev, past.map((_, i) => x(i))))} onMouseLeave={() => setHot(null)}>
        <svg viewBox="0 0 900 390" role="img" aria-label={describe(past, e, unit)}>
          {Array.from({ length: top / size + 1 }, (_, i) => i * size).map((t) => <g key={t}><path d={`M48 ${y(t)}H888`} className="gridline" /><text x="40" y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {past.map((p, i) => {
            let n = 0;
            return (
              <g key={i} opacity={hot === null || hot === i ? 1 : 0.45}>
                {p.sets.map((s, j) => {
                  const from = y(n) - (j ? 2 : 0);
                  n += s.reps;
                  return <rect key={j} x={x(i) - width / 2} y={y(n)} width={width} height={Math.max(1, from - y(n))} rx={2} fill={glow(heavy === light ? 0.6 : (s.kg - light) / (heavy - light))} />;
                })}
              </g>
            );
          })}
          {weights.map((w) => <text key={w.x} x={w.x} y="24" className="strong">{w.text}</text>)}
          {months.map((m) => <text key={m.x} x={m.x} y="382">{m.text}</text>)}
        </svg>
        {hot !== null && past[hot] && <Tip x={x(hot) + (x(hot) > 620 ? -width / 2 : width / 2)} y={90} past={past[hot]} e={e} unit={unit} now={now} />}
      </div>
      <div className="notes">
        <span>{word}, one block for each set.</span>
        {heavy > light && <><span className="row">{kgText(light)} kg<i className="ramp" />{kgText(heavy)} kg</span><span>Brighter means heavier.</span></>}
      </div>
    </>
  );
}

function Grid({ all, e, range, bodyWeight, now }: { all: Past[]; e: Exercise; range: Range; bodyWeight: number | null; now: Day }) {
  const [over, setOver] = useState<string | null>(null);
  const { cols, rows, squares } = unlockGrid(all, e, range, bodyWeight, now);
  const open = squares.filter((s) => s.day);
  const columns = { gridTemplateColumns: `30px repeat(${cols.length}, minmax(0, 1fr))` };
  const say = (s: (typeof squares)[number]) => `${setText(s, e)}: ${s.day ? `unlocked ${s.day === now ? 'today' : shortDay(s.day)}` : s.state === 'next' ? 'next to unlock' : 'locked'}`;
  return (
    <>
      <div className="unlock" style={columns} onMouseLeave={() => setOver(null)}>
        {rows.map((reps, r) => [
          <span key={reps}>{reps}</span>,
          ...squares.slice(r * cols.length, (r + 1) * cols.length).map((s) => <button key={`${reps}-${s.kg}`} className={`square ${s.state}`} aria-label={say(s)} onMouseEnter={() => setOver(say(s))} onFocus={() => setOver(say(s))} />),
        ])}
        <span />{cols.map((kg) => <span key={kg} className="mid">{kgText(kg)}</span>)}
      </div>
      <b>{over ?? `${count(open.length, 'square')} unlocked, ${open.filter((s) => s.state === 'fresh').length} of them in the last 30 days`}</b>
      <div className="notes">
        <span className="row"><i className="swatch square old" />Unlocked</span>
        <span className="row"><i className="swatch square fresh" />Unlocked in the last 30 days</span>
        <span className="row"><i className="swatch square next" />Next to unlock</span>
        <span>{e.type === 'time' ? 'Seconds' : 'Reps'} go up, {e.type === 'weight' ? 'kg' : 'added kg'} go across.</span>
      </div>
    </>
  );
}

function Numbers({ past, all, e, unit, bodyWeight, days, now }: { past: Past[]; all: Past[]; e: Exercise; unit: Unit; bodyWeight: number | null; days: number; now: Day }) {
  const last = past.at(-1)!;
  const load = (kg: number) => kg + (e.type === 'body' ? bodyWeight ?? 0 : 0);
  const worth = (s: { kg: number; reps: number }) => (unit === 'kg' ? estimate(load(s.kg), s.reps) : s.reps);
  const top = all.flatMap((p) => p.sets.map((set) => ({ set, day: p.day }))).reduce((a, b) => (worth(b.set) > worth(a.set) + 0.01 ? b : a));
  const ago = daysBetween(last.day, now);
  const stats = [
    { name: BEST[unit], value: withUnit(last.best, unit), note: unit === 'kg' && bodyWeight ? `${(last.best / bodyWeight).toFixed(2)} times body weight` : 'last session' },
    { name: 'Change', value: past.length > 1 ? signed(last.best - past[0].best, unit) : 'New', note: `over ${days === 182 ? '6 months' : '12 weeks'}` },
    { name: 'Best set', value: setText(top.set, e), note: said(top.day, now) },
    { name: 'Sessions', value: String(past.length), note: `last one ${ago === 0 ? 'today' : ago === 1 ? 'yesterday' : `${ago} days ago`}` },
  ];
  return (
    <>
      <div className="stats">{stats.map((s) => <Panel key={s.name}><span className="muted">{s.name}</span><div className="stat">{s.value}</div><small>{s.note}</small></Panel>)}</div>
      <Panel title="Latest sessions">
        <table>
          <thead><tr><th>Date</th><th>Sets</th><th>{BEST[unit]}</th><th>{e.type === 'weight' ? 'Total lifted' : e.type === 'time' ? 'Total seconds' : 'Total reps'}</th></tr></thead>
          <tbody>
            {past.slice(-5).reverse().map((p, i) => (
              <tr key={i}>
                <td>{said(p.day, now)}</td><td>{setsText(p.sets, e)}</td><td>{withUnit(p.best, unit)}</td>
                <td>{e.type === 'weight' ? `${Math.round(p.sets.reduce((n, s) => n + s.kg * s.reps, 0)).toLocaleString('en-GB')} kg` : p.sets.reduce((n, s) => n + s.reps, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </>
  );
}

const Icon = ({ view }: { view: View }) => (
  <svg width="54" height="40" viewBox="0 0 54 40" aria-hidden="true">
    {view === 'climb' && <><path d="M2 13H52M2 27H52" stroke="#3f63ac" /><path d="M3 35L14 29L23 31L33 18L42 20L51 6" className="live-dash solid" /></>}
    {view === 'sets' && [[4, 3, '#2c54a8'], [15, 4, '#2c54a8'], [26, 3, '#5a8ff0'], [37, 4, '#5a8ff0'], [48, 3, '#d5e3ff']].map(([x, n, c]) => Array.from({ length: +n }, (_, i) => <rect key={`${x}-${i}`} x={+x - 3} y={29 - i * 9} width="7" height="7" rx="1.5" fill={String(c)} />))}
    {view === 'grid' && [5, 4, 3, 2, 1].map((n, c) => Array.from({ length: 4 }, (_, r) => <rect key={`${n}-${r}`} x={2 + c * 10.5} y={30 - r * 9.5} width="8.5" height="7.5" rx="1.5" fill={r < n - 1 ? (r === n - 2 ? '#8fb8ff' : '#2c54a8') : '#152a58'} />))}
  </svg>
);
