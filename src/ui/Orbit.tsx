import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { settings } from '../core/settings';
import { GROUP_COLOUR, type LifeModule, type TodayItem } from '../core/modules';

const C = { x: 500, y: 410 };
const STARS = Array.from({ length: 72 }, (_, i) => `M${(41 + i * 173) % 1000} ${(17 + i * 89) % 820}h.01`).join('');

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  return `M${a.x} ${a.y}Q${((a.x + b.x) / 2 - dy * 0.14).toFixed(1)} ${((a.y + b.y) / 2 + dx * 0.14).toFixed(1)} ${b.x} ${b.y}`;
};

/** The outer orbit. Everything turns along ellipses of this shape, so nothing leaves the picture and neighbours stay neighbours. */
const R = { x: 425, y: 335 };
/** One full turn in seconds. */
const TURN = 300;
const turned = (p: { x: number; y: number }, a: number) => {
  const u = (p.x - C.x) / R.x, v = (p.y - C.y) / R.y, c = Math.cos(a), s = Math.sin(a);
  return { x: Math.round((C.x + (u * c - v * s) * R.x) * 10) / 10, y: Math.round((C.y + (u * s + v * c) * R.y) * 10) / 10 };
};
const calm = () => !settings.effects() || matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Kept while another page is open, so the map doesn't jump back. */
let turn = 0;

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
    return { ...g, home, dx: r * Math.cos(a), dy: r * Math.sin(a) };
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

  const wrap = useRef<HTMLDivElement>(null), layer = useRef<SVGSVGElement>(null);
  const held = useRef<{ at: number; from: number; moved: boolean } | null>(null);
  const spots = useRef(nodes);
  spots.current = nodes;
  /** Puts everything where the turn says. Done outside of React, because it happens many times a second. */
  const place = () => {
    const el = wrap.current;
    if (!el) return;
    const at = new Map(spots.current.map((n) => [n.id, turned(n, turn)]));
    const put = (b: HTMLElement, x: number, y: number) => { b.style.left = `${x / 10}%`; b.style.top = `${(y / 820) * 100}%`; };
    for (const b of el.querySelectorAll<HTMLElement>('[data-node]')) { const p = at.get(b.dataset.node!); if (p) put(b, p.x, p.y); }
    for (const b of el.querySelectorAll<HTMLElement>('[data-dx]')) { const p = at.get(b.dataset.home ?? '') ?? C; put(b, p.x + Number(b.dataset.dx), p.y + Number(b.dataset.dy)); }
    for (const n of spots.current) {
      const d = curve(at.get(n.parent ?? '') ?? C, at.get(n.id)!);
      for (const p of el.querySelectorAll(`[data-to="${n.id}"]`)) p.setAttribute('d', d);
    }
  };
  useEffect(place);
  useEffect(() => {
    let id = 0, last = 0;
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      if (now - last < 30) return;
      const s = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // Something under the pointer or picked with the keyboard has to stay put.
      if (calm() || held.current || wrap.current?.querySelector(':is(.node, .gem):is(:hover, :focus-visible)')) return;
      turn += (s / TURN) * 2 * Math.PI;
      place();
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const n = pulse && spots.current.find((x) => x.id === pulse.id);
    if (!n || calm()) return;
    const from = turned(n, turn);
    for (let i = 0; i < 12; i++) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', String(2.5 + Math.random() * 3));
      dot.setAttribute('fill', '#ffd9a0');
      layer.current?.append(dot);
      const off = () => (Math.random() - 0.5) * 90, mid = { x: (from.x + C.x) / 2 + off(), y: (from.y + C.y) / 2 + off() };
      const go = dot.animate([
        { transform: `translate(${from.x}px, ${from.y}px)`, opacity: 0 },
        { transform: `translate(${mid.x}px, ${mid.y}px)`, opacity: 1 },
        { transform: `translate(${C.x}px, ${C.y}px)`, opacity: 0.2 },
      ], { duration: 700 + Math.random() * 500, delay: i * 35, easing: 'ease-in', fill: 'both' });
      go.onfinish = go.oncancel = () => dot.remove();
    }
  }, [pulse]);

  const angle = (e: PointerEvent) => {
    const b = wrap.current!.getBoundingClientRect();
    return Math.atan2(((e.clientY - b.top) / b.height * 820 - C.y) / R.y, ((e.clientX - b.left) / b.width * 1000 - C.x) / R.x);
  };
  const grab = (e: PointerEvent) => { if (e.button === 0) held.current = { at: angle(e), from: turn, moved: false }; };
  const drag = (e: PointerEvent) => {
    const h = held.current;
    if (!h) return;
    if (!(e.buttons & 1)) return void (held.current = null);
    const by = angle(e) - h.at;
    if (!h.moved && Math.abs(Math.atan2(Math.sin(by), Math.cos(by))) < 0.03) return;
    h.moved = true;
    turn = h.from + by;
    place();
  };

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
    <div
      className="orbit" ref={wrap} onMouseMove={tilt} onMouseLeave={() => lean(0, 0)} onPointerDown={grab} onPointerMove={drag}
      onPointerLeave={() => (held.current = null)}
      // Letting go after a drag must not open what happens to be under the pointer.
      onClickCapture={(e) => { if (held.current?.moved) e.stopPropagation(); held.current = null; }}
      onPointerUp={() => setTimeout(() => (held.current = null))}
    >
      <div className="stage" ref={stage}>
        <svg viewBox="0 0 1000 820" aria-hidden="true">
          <defs>
            <radialGradient id="core">
              <stop offset="0" stopColor="#d5e3ff" />
              <stop offset=".5" stopColor="#3f7dff" stopOpacity=".45" />
              <stop offset="1" stopColor="#02040d" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d={STARS} stroke="#3d5da8" strokeWidth="2.4" strokeLinecap="round" />
          {[[262, 212], [425, 335]].map(([rx, ry]) => (
            <g key={rx} fill="none">
              <ellipse cx={C.x} cy={C.y} rx={rx} ry={ry} stroke="#1d3270" />
              <ellipse className="drift" pathLength={1000} cx={C.x} cy={C.y} rx={rx} ry={ry} />
            </g>
          ))}
          {nodes.map((n) => (
            <g key={n.id} fill="none" stroke={GROUP_COLOUR[n.group]} className={n.built ? '' : 'later'}>
              <path data-to={n.id} d={path(n)} strokeWidth="9" opacity=".1" />
              <path data-to={n.id} d={path(n)} strokeWidth="1.8" opacity=".75" />
            </g>
          ))}
          {lit && <path key={pulse.n} className="run" pathLength={200} data-to={lit.id} d={path(lit)} />}
        </svg>
        <svg className="lift" ref={layer} viewBox="0 0 1000 820" role="img" aria-label={items.length ? `${done} of ${items.length} done today` : 'Nothing to do today yet'}>
          <circle cx={C.x} cy={C.y} r="126" fill="#02040d" />
          <circle className="breathe" cx={C.x} cy={C.y} r="112" fill="url(#core)" opacity={0.15 + (items.length ? done / items.length : 0) * 0.7} />
          <path d={TICKS} stroke="#4a6dba" strokeWidth="1.2" />
          <circle cx={C.x} cy={C.y} r="125" fill="none" stroke="#1f3162" strokeWidth="4" />
          <circle className="rank-ring" cx={C.x} cy={C.y} r="125" pathLength={100} fill="none" stroke={rankColour} strokeWidth="4" strokeDasharray={`${rankPercent} 100`} transform={`rotate(-90 ${C.x} ${C.y})`} />
          {(items.length ? items : [null]).map((i, k) => (
            <path key={i ? `${i.module}/${i.key}` : 'empty'} className="part" d={arc(k, items.length || 1)} fill="none" strokeLinecap="round" stroke={i?.done ? '#ffc06a' : '#1f3162'} strokeWidth={i?.done ? 11 : 7} />
          ))}
          <text x={C.x} y="428" textAnchor="middle" className="count">{done}</text>
          <text x={C.x} y="458" textAnchor="middle" className="of">{items.length ? `of ${items.length} done` : 'done today'}</text>
        </svg>
        {places(gems, nodes).map((g) => (
          <button key={g.id} className="gem" data-home={g.home?.id} data-dx={g.dx} data-dy={g.dy} title={`Goal reached: ${g.name}`} aria-label={`Goal reached: ${g.name}`} onClick={onGem}>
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
              data-node={n.id}
              aria-pressed={picked === n.id}
              aria-label={n.built ? `${n.name}, level ${n.level}` : `${n.name}, arrives in a later version`}
              onClick={() => onPick(n.id)}
            >
              <span
                key={hit ? pulse!.n : 0}
                className={`ring ${hit ? 'hit' : ''}`}
                style={{ background: `conic-gradient(${colour} ${n.built ? n.ring ?? n.percent : 0}%, #1f3162 0)`, boxShadow: picked === n.id ? `0 0 0 4px #02040d, 0 0 0 6px ${colour}` : undefined }}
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
