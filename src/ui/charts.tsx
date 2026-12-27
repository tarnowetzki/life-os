import { useState, type ReactNode } from 'react';
import { addDays, longDay, monthName, shortDay, WEEKDAYS, weekStart, type Day } from '../core/dates';

export interface Cell {
  /** Which colour to use; see `.cell-*` in the styles. */
  tone: string;
  text: string;
  /** A colour of its own, instead of a tone. */
  fill?: string;
  dim?: boolean;
  /** Days that can't be picked, such as the future. */
  off?: boolean;
}

/** The calendar grid every module shares: one column a week, one row a day. */
export function ConsistencyChart({ now, weeks = 12, cell, legend, mark, picked, onPick }: {
  now: Day;
  weeks?: number;
  cell: (day: Day) => Cell;
  legend: { tone: string; name: string }[] | ReactNode;
  /** Something under each week. */
  mark?: (monday: Day) => ReactNode;
  picked?: Day;
  onPick?: (day: Day) => void;
}) {
  const [over, setOver] = useState<Day | null>(null);
  const first = addDays(weekStart(now), -7 * (weeks - 1));
  const columns = Array.from({ length: weeks }, (_, w) => addDays(first, w * 7));
  const shown = over ?? picked;
  return (
    <>
      <div className="grid-chart" style={{ gridTemplateColumns: `34px repeat(${weeks}, minmax(0, 1fr))` }}>
        <div className="grid-col"><span />{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
        {columns.map((mon, w) => (
          <div className="grid-col" key={mon}>
            <span>{w === 0 || monthName(mon) !== monthName(columns[w - 1]) ? monthName(mon) : ''}</span>
            {WEEKDAYS.map((_, i) => {
              const day = addDays(mon, i);
              const c = cell(day);
              return (
                <button
                  key={day}
                  type="button"
                  disabled={c.off}
                  className={`cell cell-${c.tone} ${day === picked ? 'picked' : ''} ${day === now ? 'now' : ''}`}
                  style={{ background: c.fill, opacity: c.dim ? 0.2 : undefined }}
                  aria-label={`${longDay(day)}: ${c.text}`}
                  aria-pressed={day === picked}
                  onClick={() => onPick?.(day)}
                  onMouseEnter={() => setOver(day)}
                  onMouseLeave={() => setOver(null)}
                  onFocus={() => setOver(day)}
                  onBlur={() => setOver(null)}
                />
              );
            })}
            {mark?.(mon)}
          </div>
        ))}
      </div>
      <div className="chart-foot">
        <span>{shown ? `${longDay(shown)}: ${cell(shown).text}` : 'Point at a day for details'}</span>
        <div className="legend">{Array.isArray(legend) ? legend.map((l) => <span key={l.tone}><i className={`cell-${l.tone}`} />{l.name}</span>) : legend}</div>
      </div>
    </>
  );
}

/** A percentage for each week, with gaps where there was nothing to measure. */
export function ProgressChart({ points }: { points: { week: Day; value: number | null }[] }) {
  const [over, setOver] = useState<number | null>(null);
  const W = 600, H = 190, L = 40, R = 14, T = 14, B = 28;
  const x = (i: number) => L + (i / Math.max(1, points.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / 100) * (H - T - B);
  const known = points.map((p, i) => ({ ...p, i })).filter((p): p is { week: Day; value: number; i: number } => p.value !== null);
  let line = '';
  known.forEach((p, k) => {
    const joined = k > 0 && known[k - 1].i === p.i - 1;
    line += `${joined ? 'L' : 'M'}${x(p.i)} ${y(p.value)}`;
  });
  const shown = over !== null ? points[over] : known.at(-1);
  return (
    <>
      <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Weekly percentage. ${known.map((p) => `Week of ${shortDay(p.week)}: ${p.value}%`).join('. ')}`}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="gridline" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">{v}%</text>
          </g>
        ))}
        <path d={line} className="line-glow" />
        <path d={line} className="line" />
        {known.map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={over === p.i ? 6 : 4} className="dot" />)}
        {points.map((p, i) => (
          <g key={p.week}>
            {i % 3 === 0 && <text x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : 'middle'}>{shortDay(p.week)}</text>}
            <rect x={x(i) - (W - L - R) / points.length / 2} y={0} width={(W - L - R) / points.length} height={H} fill="transparent" onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} />
          </g>
        ))}
      </svg>
      <div className="chart-foot">
        <span>{shown ? `Week of ${shortDay(shown.week)}: ${shown.value === null ? 'nothing to measure' : `${shown.value}%`}` : 'Your first week will show up here'}</span>
      </div>
    </>
  );
}
