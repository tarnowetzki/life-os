import { useMemo, useState } from 'react';
import { longDay } from '../core/dates';
import { GROUP_COLOUR } from '../core/modules';
import { levelFor, rankFor } from '../core/ranks';
import { settings } from '../core/settings';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import { areaOf } from '../goals/Goals';
import { goals } from '../goals/data';
import { reached } from '../goals/logic';
import { MODULES } from '../modules';
import { allXp, waterOn } from '../modules/others';
import { Water } from '../modules/water/Water';
import { DayLine } from '../plan/Plan';
import { tasks } from '../todo/data';
import { groups } from '../todo/logic';
import { TodoPanel } from '../todo/Screen';
import { Orbit } from '../ui/Orbit';
import { Bar, Panel, RankBadge, Tick } from '../ui/parts';

/** Everything there is to show about today. */
export function useDay() {
  const { version } = useStore();
  const now = useToday();
  const { nodes, items, rank, openTasks } = useMemo(() => {
    const on = MODULES.filter((m) => settings.moduleOn(m.id));
    const nodes = on.map((m) => ({ ...m, ...levelFor(m.built?.xp(now) ?? 0), ring: m.built?.ring?.(now) ?? null }));
    const items = on.flatMap((m) => (m.built?.today(now) ?? []).map((i) => ({ ...i, module: m.id, colour: GROUP_COLOUR[m.group] })));
    // Switching a module off hides it, but never takes away XP already earned.
    const rank = rankFor(allXp(now));
    const openTasks = groups(tasks(), now).today.filter((t) => !t.done).length;
    return { nodes, items, rank, openTasks };
    // `version` changes whenever saved data does.
  }, [version, now]);

  const left = items.filter((i) => !i.done).length;
  // Tasks stay out of the ring, but the day isn't over while some are open.
  const headline = left === 0 && openTasks ? `${openTasks} ${openTasks === 1 ? 'task' : 'tasks'} left today` : !items.length ? 'Nothing planned yet' : left === 0 ? 'That is everything for today' : `${left} ${left === 1 ? 'thing' : 'things'} left today`;
  return { now, nodes, items, rank, headline };
}

export function Today({ go, first }: { go: (page: string) => void; first?: 'plan' | 'block' }) {
  const [picked, setPicked] = useState('discipline');
  const { now, nodes, items, rank, headline } = useDay();
  const node = nodes.find((n) => n.id === picked) ?? nodes.find((n) => n.built) ?? nodes[0];

  return (
    <div className="today">
      <DayLine now={now} first={first} />
      <div className="map">
        <header className="headline"><h1>{headline}</h1><span className="muted">{longDay(now)}</span></header>
        <Orbit nodes={nodes} items={items} rankPercent={rank.percent} rankColour={rank.metal.light} picked={node?.id} onPick={setPicked} gems={reached(goals()).slice(0, 12).map((g) => ({ id: g.id, name: g.name, area: areaOf(g)?.id }))} onGem={() => go('goals')} />
        {node && (
          <Panel className="module-bar">
            <h2>{node.built ? `${node.name}, level ${node.level}` : node.name}</h2>
            {node.built ? (
              <>
                <Bar percent={node.percent} colour={GROUP_COLOUR[node.group]} />
                <span className="muted">{node.toNext} XP to level {node.level + 1}</span>
                <button className="link" onClick={() => go(node.id)}>Open {node.name}</button>
              </>
            ) : (
              <span className="muted grow">{node.about}. Arrives in a later version.</span>
            )}
          </Panel>
        )}
      </div>
      <div className="side">
        <Panel className="rank">
          <RankBadge metal={rank.metal} size={92} />
          <div className="grow">
            <span className="muted">Your rank</span>
            <div className="rank-name">{rank.name}</div>
            <Bar percent={rank.percent} colour={rank.metal.light} />
            <span>{rank.toNext}</span>
          </div>
        </Panel>
        <Panel className="list" title={items.length ? undefined : 'Start here'}>
          {items.length === 0 && (
            <div className="empty">
              {settings.moduleOn('discipline') ? (
                <>
                  <p>Add a few habits and they'll appear here on the days they're due, ready to tick off.</p>
                  <button className="primary" onClick={() => go('discipline')}>Open Discipline</button>
                </>
              ) : (
                <>
                  <p>Switch on Discipline in settings to plan your day.</p>
                  <button className="primary" onClick={() => go('settings')}>Open settings</button>
                </>
              )}
            </div>
          )}
          {items.map((i) => (
            <button key={`${i.module}/${i.key}`} className="item" aria-pressed={i.done} onClick={i.toggle ?? (() => go(i.module))}>
              <Tick on={i.done} colour={i.colour} />
              <span className="grow"><b>{i.name}</b><small>{i.note}</small></span>
              {i.xp > 0 && <span className="figure">+{i.xp} XP</span>}
              {!i.toggle && !i.done && <span className="start">Start</span>}
            </button>
          ))}
        </Panel>
        {waterOn() && <Water now={now} />}
        <TodoPanel open={() => go('todo')} />
      </div>
    </div>
  );
}
