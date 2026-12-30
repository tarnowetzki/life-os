import { useEffect, useRef, useState, type FormEvent } from 'react';
import { saveWeight, weightOn } from '../../core/body';
import { addDays, daysBetween, longDay, WEEKDAYS, weekday, weekStart, type Day } from '../../core/dates';
import { RANKS } from '../../core/ranks';
import { useStore } from '../../core/store';
import { useToday } from '../../core/useToday';
import { ConsistencyChart } from '../../ui/charts';
import { WeightGoal } from '../../goals/WeightGoal';
import { Bar, Panel, RankBadge } from '../../ui/parts';
import { EFFORTS } from './Activity';
import * as data from './data';
import {
  addLoad, cap, count, daysTrained, f1, kgText, ladder, liftRank, listing, MUSCLES, nextWorkout, noLoad, overallStep, RANKED, recovery, weeklyGoal, weekStreak,
  type Kind, type Muscle, type Recovery, type Table,
} from './logic';
import { Body3D, Credit } from './Body3D';
import { Ask, KINDS, num, Segments, Stepper } from './parts';

const STATES: { id: Recovery['state']; name: string; colour: string }[] = [
  { id: 'trained', name: 'Just trained', colour: '#ffbf96' },
  { id: 'recovering', name: 'Recovering', colour: '#8a6a58' },
  { id: 'fresh', name: 'Fresh', colour: '#234249' },
];
const ORDER: Kind[] = ['weights', 'cardio', 'sport'];

export function Overview({ start, see, day, onDay, change }: {
  start: (kind: Kind) => void; see: (exercise: string) => void;
  day: Day | null; onDay: (day: Day | null) => void; change: (e: data.Edit) => void;
}) {
  useStore();
  const now = useToday();
  const split = data.split();
  const recover = recovery(data.sessions(), data.activities(), data.find, now);
  const [grow, setGrow] = useState(0);
  const next = nextWorkout(split, data.sessions(), now);
  const trains = [...new Set(next?.workout.exercises.flatMap((p) => data.find(p.exercise)?.main ?? []))];
  // By the day it is planned for, some of them will have rested longer.
  const tired = trains.filter((m) => recover[m].wait > daysBetween(now, next!.day));
  const are = (l: string[]) => `${cap(listing(l))} ${l.length > 1 || /s$/.test(l[0]) ? 'are' : 'is'}`;
  const text = !next ? 'Every day in your split is a rest day.'
    : !trains.length ? 'Add exercises in My split.'
    : next.day !== now ? `Planned for ${longDay(next.day)}.${tired.length ? '' : ` ${are(trains)} fresh by then.`}`
    : tired.length ? `${are(tired)} still recovering, so today suits rest or cardio.`
    : `${are(trains)} fresh.`;

  return (
    <div className="overview">
      <Panel className="next-up">
        <div className="grow"><span className="muted">Next in your split</span><h2 className="page-title">{next?.workout.name ?? 'Rest'}</h2><span>{text}</span></div>
        <div className="row wrap">
          <button className="primary" onClick={() => start('weights')}>Start workout</button>
          <button className="quiet" onClick={() => start('cardio')}>Log cardio</button>
          <button className="quiet" onClick={() => start('sport')}>Log sport</button>
        </div>
      </Panel>
      <div className="columns">
        <RecoveryPanel recover={recover} now={now} grow={grow} />
        <div className="stack"><Strength see={see} now={now} /><WeightGoal now={now} onGrow={setGrow} /></div>
      </div>
      <div className="columns">
        <Consistency now={now} day={day} onDay={onDay} change={(e) => (e.day === now && !e.session && !e.activity ? start('weights') : change(e))} />
        <Week now={now} />
      </div>
    </div>
  );
}

function RecoveryPanel({ recover, now, grow }: { recover: Record<Muscle, Recovery>; now: Day; grow: number }) {
  const [over, setOver] = useState<Muscle | null>(null);
  const [facing, setFacing] = useState<Muscle | null>(null);
  const [xray, setXray] = useState(false);
  const week = noLoad();
  for (const s of data.sessions()) if (s.day >= weekStart(now) && s.day <= now) for (const x of s.exercises) { const e = data.find(x.exercise); if (e) addLoad(week, e, x.sets.length); }
  const when = (wait: number) => (wait === 1 ? 'tomorrow' : WEEKDAYS[weekday(addDays(now, wait)) - 1]);
  const ago = (day: Day | null) => {
    const n = day && daysBetween(day, now);
    return n === null ? 'not trained yet' : n === 0 ? 'trained today' : n === 1 ? 'trained yesterday' : `last trained ${n} days ago`;
  };
  const cold = MUSCLES.filter((m) => !recover[m].last || daysBetween(recover[m].last, now) >= 7);
  const seen = over ?? facing;
  const about = seen && `${cap(seen)}: ${ago(recover[seen].last)}, ${recover[seen].wait > 0 ? `ready ${when(recover[seen].wait)}` : 'fresh'}`;
  const inState = (id: Recovery['state']) => MUSCLES.filter((m) => recover[m].state === id).map((m) => cap(m) + (recover[m].wait > 0 ? ` (${when(recover[m].wait)})` : '')).join(', ') || 'None';
  return (
    <Panel className="recovery" title="Muscle recovery" side={about || 'Tap a muscle for details'}>
      <Body3D height={520} label={STATES.map((s) => `${s.name}: ${inState(s.id)}`).join('. ')} heat={(m) => ({ trained: 1, recovering: 0.4, fresh: 0 })[recover[m].state]} flat={(m) => STATES.find((s) => s.id === recover[m].state)!.colour} over={over ?? facing} onOver={setOver} facing={facing} xray={xray} grow={grow} />
      <div className="row wrap"><button className="quiet" aria-pressed={xray} onClick={() => setXray(!xray)}>{xray ? 'Muscles' : 'X-ray'}</button><span className="muted small">Drag to turn</span></div>
      <div className="states">
        {STATES.map((s) => <div key={s.id}><i style={{ background: s.colour }} /><span><b>{s.name}</b><small>{inState(s.id)}</small></span></div>)}
      </div>
      <span className="muted">{cold.length ? `Not trained in the last 7 days: ${cold.join(', ')}.` : 'Every muscle was trained in the last 7 days.'}</span>
      <div className="between"><b>Sets this week</b><small>Helping muscles count half</small></div>
      <div className="volumes">
        {MUSCLES.map((m) => <button key={m} aria-pressed={facing === m} onClick={() => setFacing(facing === m ? null : m)}><span>{cap(m)}</span><Bar percent={Math.min(100, (week[m] / 16) * 100)} colour={week[m] >= 10 ? '#ffbf96' : undefined} /><em>{f1(week[m])}</em></button>)}
      </div>
      <Credit />
    </Panel>
  );
}

function Strength({ see, now }: { see: (exercise: string) => void; now: Day }) {
  const [editing, setEditing] = useState(false);
  const kg = weightOn(now);
  const table = data.table();
  if (!kg || !table || editing) return <RankForm kg={kg} table={table} onDone={() => setEditing(false)} />;

  const lifts = RANKED.map((id) => {
    const past = data.history(id);
    return { id, name: data.find(id)!.name, rank: past.length ? liftRank(id, Math.max(...past.map((p) => p.best)), kg, table) : null };
  });
  const ranked = lifts.flatMap((l) => l.rank ?? []);
  const overall = ranked.length ? ladder(RANKED[0], table)[overallStep(ranked)] : null;
  return (
    <Panel className="strength">
      <div className={`strength-head ${overall ? '' : 'unranked'}`}>
        <RankBadge metal={RANKS[overall?.rank ?? 0]} size={72} />
        <div className="grow"><span className="muted">Strength rank</span><div className="rank-name">{overall?.name ?? 'Not ranked yet'}</div></div>
      </div>
      {lifts.map(({ id, name, rank }) => (
        <button key={id} className={`lift-row ${rank ? '' : 'unranked'}`} onClick={() => see(id)}>
          <RankBadge metal={RANKS[rank?.now.rank ?? 0]} size={46} />
          <span className="grow">
            <span className="lift-name"><b>{name}</b><b>{rank?.now.name ?? ''}</b></span>
            <Bar percent={rank ? Math.max(4, rank.percent) : 0} colour={RANKS[rank?.now.rank ?? 0].mid} />
            <small>{!rank ? 'Log it once to get a rank' : rank.next ? `${f1(rank.toNext)} kg to ${rank.next.name}` : 'Top rank'}</small>
          </span>
        </button>
      ))}
      <button className="link start" onClick={() => setEditing(true)}>At {kgText(kg)} kg body weight. Change</button>
    </Panel>
  );
}

function RankForm({ kg, table, onDone }: { kg: number | null; table: Table | null; onDone: () => void }) {
  const [weight, setWeight] = useState(kg ? String(kg) : '');
  const [chosen, setChosen] = useState<Table | ''>(table ?? '');
  const ready = num(weight) > 0 && chosen !== '';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (num(weight) !== kg) void saveWeight(num(weight));
    if (chosen !== table) void data.setTable(chosen);
    onDone();
  };
  return (
    <Panel className="strength" title="Strength rank">
      <p className="muted">Ranks compare your best lifts with your body weight, so a bench press of your own weight counts the same for everyone.</p>
      <form onSubmit={submit}>
        <div className="field"><span className="muted">Your body weight, kg</span><Stepper label="Your body weight, kg" value={weight} step={0.5} onChange={setWeight} /></div>
        <div className="field"><span className="muted">Which strength table fits you?</span><Segments label="Which strength table fits you?" options={[{ id: 'men', name: 'Men' }, { id: 'women', name: 'Women' }]} value={chosen as Table} onPick={setChosen} /></div>
        <div className="form-foot">
          <button className="primary" disabled={!ready}>Show my ranks</button>
          {kg && table && <button type="button" className="quiet" onClick={onDone}>Cancel</button>}
        </div>
      </form>
    </Panel>
  );
}

function Consistency({ now, day, onDay, change }: { now: Day; day: Day | null; onDay: (day: Day | null) => void; change: (e: data.Edit) => void }) {
  const [only, setOnly] = useState<Kind | 'rest' | null>(null);
  const days = data.days();
  const goal = weeklyGoal(data.split());
  const began = [...days.keys()].reduce((a, b) => (a < b ? a : b), now);
  const from = addDays(weekStart(now), -77);
  const kindsOn = (d: Day) => ORDER.filter((k) => days.get(d)?.some((t) => t.kind === k));
  const shown = Array.from({ length: daysBetween(from, now) + 1 }, (_, i) => addDays(from, i)).filter((d) => d >= began);
  const counts = {
    ...(Object.fromEntries(ORDER.map((k) => [k, shown.filter((d) => kindsOn(d).includes(k)).length])) as Record<Kind, number>),
    rest: shown.filter((d) => d !== now && !days.has(d)).length,
  };
  const colour = (kinds: Kind[]) => {
    const part = 100 / kinds.length;
    return kinds.length === 1 ? KINDS[kinds[0]].colour : `linear-gradient(135deg, ${kinds.map((k, i) => `${KINDS[k].colour} ${i * part + (i ? 2 : 0)}% ${(i + 1) * part - 2}%, #0a1b20 0 ${(i + 1) * part + 2}%`).join(', ')})`;
  };
  return (
    <Panel className="wide" title="Consistency, last 12 weeks">
      <ConsistencyChart
        now={now}
        picked={day ?? undefined}
        onPick={(d) => onDay(d === day ? null : d)}
        mark={(monday) => (daysTrained(days, monday, now) >= goal ? <span className="reached">✓</span> : null)}
        cell={(d) => {
          if (d > now || d < began) return { tone: 'out', text: d > now ? 'still to come' : 'nothing logged', off: d > now };
          const kinds = kindsOn(d);
          if (!kinds.length) return { tone: d === now ? 'open' : 'rest', text: d === now ? 'nothing logged yet' : 'rest day', dim: !!only && (only !== 'rest' || d === now) };
          const dim = !!only && !kinds.includes(only as Kind);
          return { tone: '', fill: colour(only && !dim ? [only as Kind] : kinds), dim, text: days.get(d)!.map((t) => t.text).join(' and ') };
        }}
        legend={
          <>
            {[...ORDER, 'rest' as const].map((k) => (
              <button key={k} aria-pressed={only === k} className={only && only !== k ? 'faded' : ''} onClick={() => setOnly(only === k ? null : k)}>
                <i className={k === 'rest' ? 'cell-rest' : ''} style={k === 'rest' ? undefined : { background: KINDS[k].colour }} />{k === 'rest' ? 'Rest' : KINDS[k].name}<span className="muted">{counts[k]}</span>
              </button>
            ))}
          </>
        }
      />
      <span className="muted small">✓ weekly target reached. A split square is two kinds in one day.{day ? '' : ' Click a day to change it.'}</span>
      {day && <DayLog key={day} day={day} change={change} />}
    </Panel>
  );
}

function DayLog({ day, change }: { day: Day; change: (e: data.Edit) => void }) {
  const [gone, setGone] = useState<{ name: string; remove: () => void } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const logged = [
    ...data.sessions().filter((s) => s.day === day).map((session) => {
      const names = session.exercises.flatMap((x) => data.find(x.exercise)?.name ?? []);
      return {
        id: session.id, kind: 'weights' as Kind, name: `${session.name} workout`, edit: { day, session }, remove: () => void data.deleteSession(session.id),
        text: `${count(session.exercises.reduce((n, x) => n + x.sets.length, 0), 'set')}, ${listing(names)}`,
      };
    }),
    ...data.activities().filter((a) => a.day === day).map((activity) => ({
      id: activity.id, kind: activity.kind as Kind, name: activity.name, edit: { day, activity }, remove: () => void data.deleteActivity(activity.id),
      text: [`${f1(activity.minutes)} min`, activity.km ? `${f1(activity.km)} km` : '', EFFORTS[activity.effort].name].filter(Boolean).join(', '),
    })),
  ];
  return (
    <div className="day-log" ref={box}>
      <h2>{longDay(day)}</h2>
      {logged.map((l) => (
        <div className="row" key={l.id}>
          <i className="swatch" style={{ background: KINDS[l.kind].colour }} />
          <span className="grow"><b>{l.name}</b><small>{l.text}</small></span>
          <button className="link" aria-label={`Edit ${l.name}`} onClick={() => change(l.edit)}>Edit</button>
          <button className="link" aria-label={`Delete ${l.name}`} onClick={() => setGone(l)}>Delete</button>
        </div>
      ))}
      {!logged.length && <p className="muted">Nothing logged on this day.</p>}
      <button className="quiet" onClick={() => change({ day })}>Add something for this day</button>
      {gone && <Ask title={`Delete ${gone.name}?`} text={`This removes it from ${longDay(day)}, and from your progress and XP.`} yes="Delete it" onYes={gone.remove} onClose={() => setGone(null)} />}
    </div>
  );
}

function Week({ now }: { now: Day }) {
  const days = data.days();
  const goal = weeklyGoal(data.split());
  const monday = weekStart(now);
  const n = daysTrained(days, monday, now);
  const week = Array.from({ length: 7 }, (_, i) => days.get(addDays(monday, i)) ?? []);
  return (
    <Panel title="This week">
      <div><div className="huge">{n}</div><span className="muted">{n === 1 ? 'day' : 'days'} trained, target {goal}</span></div>
      <div className="pips">{Array.from({ length: goal }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div>
      <span>{n >= goal ? 'Weekly target reached' : `${goal - n} to go`}</span>
      {ORDER.map((k) => <div className="row" key={k}><i className="swatch" style={{ background: KINDS[k].colour }} /><span className="grow">{KINDS[k].name}</span><b>{week.filter((d) => d.some((t) => t.kind === k)).length}</b></div>)}
      <span className="muted push-down">Streak: <b className="bright">{count(weekStreak(days, goal, now), 'week')}</b> on target. Rest days never break it.</span>
    </Panel>
  );
}
