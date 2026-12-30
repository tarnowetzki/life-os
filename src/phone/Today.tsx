import type { KeyboardEvent, ReactNode } from 'react';
import { longDay } from '../core/dates';
import { GROUP_COLOUR } from '../core/modules';
import { useDay } from '../screens/Today';
import { goals } from '../goals/data';
import { next, open, part as share, timeLeft } from '../goals/logic';
import { DayLine } from '../plan/Plan';
import { waterOn } from '../modules/others';
import { Water } from '../modules/water/Water';
import { settings } from '../core/settings';
import { Bar, Panel, RankBadge, Tick } from '../ui/parts';
import type { Page } from './App';
import { Quick, type Logging } from '../modules/mood/day';
import { MoodCard, type Asked } from './Mood';
import { SleepCard } from './Sleep';

type Day = ReturnType<typeof useDay>;

export function Today({ light, go, fillNight, ask, log }: { light: ReactNode; go: (page: Page) => void; fillNight: () => void; ask: (a: Asked) => void; log: (l: Logging) => void }) {
  const { now, nodes, items, rank, headline } = useDay();
  const going = open(goals());
  return (
    <>
      <header className="top"><div><small>{longDay(now)}</small><h1>{headline}</h1></div>{light}</header>
      <DayLine now={now} />
      {settings.moduleOn('sleep') && <SleepCard now={now} open={fillNight} />}
      {settings.moduleOn('mood') && <><MoodCard now={now} open={ask} /><Panel><Quick day={now} open={log} /></Panel></>}
      <Ring nodes={nodes} items={items} rank={rank} go={go} />
      <Panel className="rank-line"><RankBadge metal={rank.metal} size={34} /><b className="grow">{rank.name}</b><small>{rank.toNext}</small></Panel>
      <Panel className="list">
        {items.length === 0 && <p className="empty">Nothing planned for today. Add habits in Discipline on your laptop, and they show up here on the days they're due.</p>}
        {items.map((i) => (
          <button key={`${i.module}/${i.key}`} className="item" aria-pressed={i.done} onClick={i.toggle ?? (() => go(i.module === 'gym' || i.module === 'money' || i.module === 'reading' ? i.module : 'today'))}>
            <Tick on={i.done} colour={i.colour} />
            <span className="grow"><b>{i.name}</b><small>{i.note}</small></span>
            {!i.toggle && !i.done ? <span className="start">Start</span> : i.xp > 0 && <span className="figure">+{i.xp} XP</span>}
          </button>
        ))}
      </Panel>
      {waterOn() && <Water now={now} />}
      <Panel title="Goals" side={<button className="link" onClick={() => go('goals')}>{going.length ? 'See all' : 'Add one'}</button>}>
        {!going.length && <p className="muted">Something you want to reach, with steps on the way.</p>}
        {going.slice(0, 3).map((g) => (
          <button key={g.id} className="goal-line-item" onClick={() => go('goals')}>
            <span className="between"><b>{g.name}</b><small>{Math.round(share(g) * 100)}%</small></span>
            <Bar percent={share(g) * 100} colour="#ffc06a" />
            <small>{[next(g) && `Next: ${next(g)!.name}`, timeLeft(g, now)].filter(Boolean).join(', ') || 'All steps done'}</small>
          </button>
        ))}
      </Panel>
    </>
  );
}

const at = (turn: number, r: number, C: { x: number; y: number }) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(C.x + r * Math.cos(a)).toFixed(1)} ${(C.y + r * Math.sin(a)).toFixed(1)}`;
};
function part(i: number, n: number, c: { x: number; y: number }) {
  if (n === 1) return `M${at(0, 62, c)}A62 62 0 1 1 ${at(0.9999, 62, c)}`;
  const gap = Math.min(0.036, 0.4 / n);
  const [from, to] = [i / n + gap / 2, (i + 1) / n - gap / 2];
  return `M${at(from, 62, c)}A62 62 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to, 62, c)}`;
}

/** Today's ring, with the modules that are ready on both sides of it. */
function Ring({ nodes, items, rank, go }: Pick<Day, 'nodes' | 'items' | 'rank'> & { go: (page: Page) => void }) {
  const ready = nodes.filter((n) => n.built);
  const rows = Math.ceil(ready.length / 2);
  const done = items.filter((i) => i.done).length;
  // Three rows fit next to the ring. More make it taller.
  const extra = Math.max(0, rows - 3) * 89;
  const C = { x: 179, y: 133 + extra / 2 };
  const spot = (i: number) => ({ x: i % 2 ? 312 : 46, y: rows < 2 ? C.y : (rows < 3 ? 50 : 32) + Math.floor(i / 2) * (rows < 3 ? 148 : 89) });
  return (
    <svg className="mini" viewBox={`0 0 358 ${262 + extra}`} role="group" aria-label={`${items.length ? `${done} of ${items.length} done today` : 'Nothing to do today'}. ${ready.map((n) => `${n.name}, level ${n.level}`).join('. ')}`}>
      <ellipse cx={C.x} cy={C.y} rx="140" ry={98 + extra / 2} fill="none" stroke="#1d3270" />
      {ready.map((n, i) => {
        const { x, y } = spot(i);
        const colour = GROUP_COLOUR[n.group];
        return (
          <g key={n.id} {...(['sleep', 'gym', 'diet', 'mood', 'money', 'reading', 'deepwork'].includes(n.id) && { role: 'button', tabIndex: 0, 'aria-label': `Open ${n.name}`, onClick: () => go(n.id as Page), onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && go(n.id as Page) })}>
            <rect x={x - 46} y={y - 28} width="92" height="76" fill="transparent" />
            <path d={`M${C.x} ${C.y}L${x} ${y}`} stroke={colour} strokeWidth="1.5" opacity=".5" />
            <circle cx={x} cy={y} r="26" fill="#02040d" />
            <circle cx={x} cy={y} r="22" fill="none" stroke="#1f3162" strokeWidth="5" />
            <circle className="fill" cx={x} cy={y} r="22" fill="none" stroke={colour} strokeWidth="5" pathLength={100} strokeDasharray={`${n.ring ?? n.percent} 100`} transform={`rotate(-90 ${x} ${y})`} />
            <text x={x} y={y + 6} className="level">{n.level}</text>
            <text x={x} y={y + 43} className="label">{n.name}</text>
          </g>
        );
      })}
      <circle cx={C.x} cy={C.y} r="80" fill="#02040d" />
      <circle cx={C.x} cy={C.y} r="77" fill="none" stroke="#1f3162" strokeWidth="3" />
      <circle className="fill" cx={C.x} cy={C.y} r="77" fill="none" stroke={rank.metal.light} strokeWidth="3" pathLength={100} strokeDasharray={`${rank.percent} 100`} transform={`rotate(-90 ${C.x} ${C.y})`} />
      {(items.length ? items : [null]).map((i, k) => (
        <path key={i ? `${i.module}/${i.key}` : 'none'} className="part" d={part(k, items.length || 1, C)} fill="none" strokeLinecap="round" stroke={i?.done ? '#ffc06a' : '#1f3162'} strokeWidth={i?.done ? 9 : 6} />
      ))}
      <text x={C.x} y={C.y + 9} className="count">{done}</text>
      <text x={C.x} y={C.y + 30} className="label">{items.length ? `of ${items.length} done` : 'done today'}</text>
    </svg>
  );
}
