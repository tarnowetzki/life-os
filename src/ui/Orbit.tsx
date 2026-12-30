import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { GROUP_COLOUR, type LifeModule, type TodayItem } from '../core/modules';

const C = { x: 500, y: 410 };
const STARS = Array.from({ length: 72 }, (_, i) => `M${(41 + i * 173) % 1000} ${(17 + i * 89) % 820}h.01`).join('');

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  return `M${a.x} ${a.y}Q${Math.round((a.x + b.x) / 2 - dy * 0.14)} ${Math.round((a.y + b.y) / 2 + dx * 0.14)} ${b.x} ${b.y}`;
};

const point = (turn: number, r: number) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(C.x + r * Math.cos(a)).toFixed(1)} ${(C.y + r * Math.sin(a)).toFixed(1)}`;
};
const TICKS = Array.from({ length: 72 }, (_, i) => `M${point(i / 72, 137)}L${point(i / 72, i % 6 ? 141 : 146)}`).join('');

function arc(i: number, n: number) {
  if (n === 1) return `M${point(0, 104)}A104 104 0 1 1 ${point(0.9999, 104)}`;
  const gap = Math.min(0.022, 0.25 / n);
  const from = i / n + gap / 2, to = (i + 1) / n - gap / 2;
  return `M${point(from, 104)}A104 104 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(to, 104)}`;
}

export interface Node extends LifeModule {
  level: number;
  percent: number;
  toNext: number;
  /** Fills the circle with something else than the way to the next level. */
  ring: number | null;
}

/** The skill map: today's ring in the middle, with every switched-on module in orbit around it. */
/** Reached goals: gold stars next to the part of life they belong to, or around the middle. */
export interface Gem {
  id: string;
  name: string;
  area?: string;
}
function places(gems: Gem[], nodes: Node[]) {
  const seen = new Map<string, number>();
  return gems.map((g) => {
    const home = nodes.find((n) => n.id === g.area), key = home?.id ?? '', i = seen.get(key) ?? 0;
    seen.set(key, i + 1);
    // Above the circle first, then to both sides. The name sits below it.
    const a = home ? -Math.PI / 2 + Math.ceil(i / 2) * (i % 2 ? 0.62 : -0.62) : -Math.PI / 3 + i * 0.4, r = home ? 52 : 168;
    return { ...g, x: (home ?? C).x + r * Math.cos(a), y: (home ?? C).y + r * Math.sin(a) };
  });
}

export function Orbit({ nodes, items, rankPercent, rankColour, picked, onPick, gems = [], onGem }: {
  nodes: Node[];
  items: (TodayItem & { module: string })[];
  rankPercent: number;
  rankColour: string;
  picked?: string;
  onPick: (id: string) => void;
  gems?: Gem[];
  onGem?: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [pulse, setPulse] = useState<{ id: string; n: number } | null>(null);
  const before = useRef<Map<string, boolean> | null>(null);
  const done = items.filter((i) => i.done).length;

  // Send light along the beam when something has just been finished.
  useEffect(() => {
    const old = before.current;
    before.current = new Map(items.map((i) => [`${i.module}/${i.key}`, i.done]));
    const fresh = old && items.find((i) => i.done && old.get(`${i.module}/${i.key}`) === false);
    if (fresh) setPulse((p) => ({ id: fresh.module, n: (p?.n ?? 0) + 1 }));
  }, [items]);

  const find = (id?: string) => nodes.find((n) => n.id === id);
  const path = (n: Node) => curve(find(n.parent) ?? C, n);
  const lit = pulse && find(pulse.id);

  const lean = (x: number, y: number) => {
    stage.current?.style.setProperty('--rx', `${y}deg`);
    stage.current?.style.setProperty('--ry', `${x}deg`);
  };
  const tilt = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    lean(((e.clientX - r.left) / r.width - 0.5) * 7, -((e.clientY - r.top) / r.height - 0.5) * 7);
  };

  return (
    <div className="orbit" onMouseMove={tilt} onMouseLeave={() => lean(0, 0)}>
      <div className="stage" ref={stage}>
        <svg viewBox="0 0 1000 820" aria-hidden="true">
          <defs>
            <radialGradient id="core">
              <stop offset="0" stopColor="#c9fff2" />
              <stop offset=".5" stopColor="#3fae9f" stopOpacity=".45" />
              <stop offset="1" stopColor="#061216" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d={STARS} stroke="#3d6770" strokeWidth="2.4" strokeLinecap="round" />
          {[[262, 212], [425, 335]].map(([rx, ry]) => (
            <g key={rx} fill="none">
              <ellipse cx={C.x} cy={C.y} rx={rx} ry={ry} stroke="#1c3b42" />
              <ellipse className="drift" pathLength={1000} cx={C.x} cy={C.y} rx={rx} ry={ry} />
            </g>
          ))}
          {nodes.map((n) => (
            <g key={n.id} fill="none" stroke={GROUP_COLOUR[n.group]} className={n.built ? '' : 'later'}>
              <path d={path(n)} strokeWidth="9" opacity=".1" />
              <path d={path(n)} strokeWidth="1.8" opacity=".75" />
            </g>
          ))}
          {lit && <path key={pulse.n} className="run" pathLength={200} d={path(lit)} />}
        </svg>
        <svg className="lift" viewBox="0 0 1000 820" role="img" aria-label={items.length ? `${done} of ${items.length} done today` : 'Nothing to do today yet'}>
          <circle cx={C.x} cy={C.y} r="126" fill="#061216" />
          <circle className="breathe" cx={C.x} cy={C.y} r="112" fill="url(#core)" opacity={0.15 + (items.length ? done / items.length : 0) * 0.7} />
          <path d={TICKS} stroke="#4c7a80" strokeWidth="1.2" />
          <circle cx={C.x} cy={C.y} r="125" fill="none" stroke="#1f3c43" strokeWidth="4" />
          <circle className="rank-ring" cx={C.x} cy={C.y} r="125" pathLength={100} fill="none" stroke={rankColour} strokeWidth="4" strokeDasharray={`${rankPercent} 100`} transform={`rotate(-90 ${C.x} ${C.y})`} />
          {(items.length ? items : [null]).map((i, k) => (
            <path key={i ? `${i.module}/${i.key}` : 'empty'} className="part" d={arc(k, items.length || 1)} fill="none" strokeLinecap="round" stroke={i?.done ? '#7fe3d1' : '#1f3c43'} strokeWidth={i?.done ? 11 : 7} />
          ))}
          <text x={C.x} y="428" textAnchor="middle" className="count">{done}</text>
          <text x={C.x} y="458" textAnchor="middle" className="of">{items.length ? `of ${items.length} done` : 'done today'}</text>
        </svg>
        {places(gems, nodes).map((g) => (
          <button key={g.id} className="gem" style={{ left: `${g.x / 10}%`, top: `${(g.y / 820) * 100}%` }} title={`Goal reached: ${g.name}`} aria-label={`Goal reached: ${g.name}`} onClick={onGem}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1L15.2 8.8L23 12L15.2 15.2L12 23L8.8 15.2L1 12L8.8 8.8Z" /></svg>
          </button>
        ))}
        {nodes.map((n) => {
          const colour = GROUP_COLOUR[n.group];
          const hit = lit?.id === n.id;
          return (
            <button
              key={n.id}
              className={`node ${n.built ? '' : 'later'}`}
              style={{ left: `${n.x / 10}%`, top: `${(n.y / 820) * 100}%` }}
              aria-pressed={picked === n.id}
              aria-label={n.built ? `${n.name}, level ${n.level}` : `${n.name}, arrives in a later version`}
              onClick={() => onPick(n.id)}
            >
              <span
                key={hit ? pulse!.n : 0}
                className={`ring ${hit ? 'hit' : ''}`}
                style={{ background: `conic-gradient(${colour} ${n.built ? n.ring ?? n.percent : 0}%, #1f3c43 0)`, boxShadow: picked === n.id ? `0 0 0 4px #061216, 0 0 0 6px ${colour}` : undefined }}
              >
                <span>{n.built ? n.level : <Lock />}</span>
              </span>
              <span className="name">{n.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const Lock = () => (
  <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 8H14V15H4ZM6 8V5.5A3 3 0 0 1 12 5.5V8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);
