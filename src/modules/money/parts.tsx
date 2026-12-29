import { useState } from 'react';
import { monthName, shortDay, type Day } from '../../core/dates';
import { store } from '../../core/store';
import { Segments } from '../../ui/parts';
import { categories, categoryName, confirm, entries, finish, finished, goals, repeats, saveGoal } from './data';
import { addMonths, canFinish, cents, euro, goalIn, goalText, inMonth, longMonth, monthOf, reached, rows, scale, SIDES, totals, toward, typed, waiting, XP, year, type Goal, type Month, type Side } from './logic';
import './money.css';

/** What to open: a category to add to, an amount to change, a repeating one to confirm, or a category itself. */
export type Asked =
  | { kind: 'add'; category: string; month: Month }
  | { kind: 'entry'; id: string }
  | { kind: 'repeat'; id: string; month: Month }
  | { kind: 'category'; side: Side; id?: string };
export type Open = (a: Asked) => void;

const KEY = 'lifeos-money-hidden';
let hidden = globalThis.localStorage?.getItem(KEY) === '1';
export const isHidden = () => hidden;
export const money = (n: number) => (hidden ? '€•••' : euro(n));

/** Hides every amount, on this device only. */
export function Eye() {
  return (
    <button className="eye" aria-pressed={hidden} aria-label={hidden ? 'Show amounts' : 'Hide amounts'} title={hidden ? 'Show amounts' : 'Hide amounts'} onClick={() => { hidden = !hidden; localStorage.setItem(KEY, hidden ? '1' : '0'); store.touch(); }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2.5 12C6 5.5 18 5.5 21.5 12C18 18.5 6 18.5 2.5 12Z" /><circle cx="12" cy="12" r="3" />{hidden && <path d="M4 20L20 4" />}</svg>
    </button>
  );
}

export const Loop = () => (
  <svg className="loop" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="every month"><path d="M4 11A8 8 0 0 1 18.5 7M20 13A8 8 0 0 1 5.5 17M18.5 2.5V7H14M5.5 21.5V17H10" /></svg>
);

export function Move({ name, what, back, on }: { name: string; what: string; back: () => void; on?: () => void }) {
  return <div className="money-move"><button className="round" aria-label={`${what} before`} onClick={back}>‹</button><b>{name}</b><button className="round" aria-label={`${what} after`} disabled={!on} onClick={on}>›</button></div>;
}

/** Where the month's money went, with the totals. */
export function Summary({ month, now, pick }: { month: Month; now: Day; pick: (m: Month) => void }) {
  const t = totals(entries(), month);
  const parts = [[t.out, SIDES.out.colour], [t.invested, SIDES.invested.colour], [t.left, SIDES.in.colour]] as const;
  const kept = t.in > 0 ? Math.round(((t.in - t.out) / t.in) * 100) : 0;
  return (
    <>
      <Move name={longMonth(month)} what="Month" back={() => pick(addMonths(month, -1))} on={month < monthOf(now) ? () => pick(addMonths(month, 1)) : undefined} />
      <div className="split" aria-hidden="true">{parts.map(([n, colour]) => n > 0 && <i key={colour} style={{ flexGrow: n, background: colour }} />)}</div>
      <div className="four">
        <div><small>In</small><b>{money(t.in)}</b></div>
        <div><small style={{ color: SIDES.out.colour }}>Out</small><b>{money(t.out)}</b></div>
        <div><small style={{ color: SIDES.invested.colour }}>Invested</small><b>{money(t.invested)}</b></div>
        <div><small style={{ color: SIDES.in.colour }}>{t.left < 0 ? 'Short' : 'Left over'}</small><b>{money(Math.abs(t.left))}</b></div>
      </div>
      {!t.any ? <small>Nothing here yet. Tap a category to add an amount.</small> : t.left < 0 ? <small>More went out than came in this month.</small> : kept > 0 && <small>You kept {kept}% of what came in, counting what you invested.</small>}
    </>
  );
}

/** Every category of one kind, to tap and add to. */
export function Group({ side, month, open }: { side: Side; month: Month; open: Open }) {
  const list = rows(entries(), categories(), side, month);
  const most = Math.max(1, ...list.map((r) => r.cents));
  const { name, colour } = SIDES[side];
  const often = new Set(repeats().filter((r) => r.from <= month && (!r.until || month <= r.until)).map((r) => r.category));
  return (
    <section className="group" aria-label={name}>
      <header><h2 style={{ color: colour }}>{name}</h2><span>{money(list.reduce((t, r) => t + r.cents, 0))}</span><button className="round" aria-label={`New category, ${name}`} title="New category" onClick={() => open({ kind: 'category', side })}>+</button></header>
      {list.map(({ category: c, cents: n }) => (
        <button key={c.id} className="line" onClick={() => open({ kind: 'add', category: c.id, month })}>
          <b>{c.name}</b>{often.has(c.id) && <Loop />}
          <i><u style={{ width: `${Math.max(0, (n / most) * 100)}%`, background: colour }} /></i>
          <em className={n ? '' : 'none'}>{money(n)}</em>
        </button>
      ))}
    </section>
  );
}

export function Waiting({ month, open }: { month: Month; open: Open }) {
  const list = waiting(repeats(), entries(), month);
  if (!list.length) return null;
  return (
    <section className="group waiting" aria-label="To confirm">
      <header><h2>To confirm</h2>{list.length > 1 && <button className="link" onClick={() => void confirm(list, month)}>Confirm all {list.length}</button>}</header>
      <small>These come back every month. They count once you confirm them.</small>
      {list.map((r) => (
        <div key={r.id} className="line">
          <button className="grow" onClick={() => open({ kind: 'repeat', id: r.id, month })}><b>{r.note || categoryName(r.category)}</b><small>{r.note ? `${categoryName(r.category)}, ` : `${SIDES[r.side].name}, `}{money(r.cents)}</small></button>
          <button className="quiet" aria-label={`Confirm ${r.note || categoryName(r.category)}`} onClick={() => void confirm([r], month)}>Confirm</button>
        </div>
      ))}
    </section>
  );
}

export function Finish({ month, now }: { month: Month; now: Day }) {
  const t = totals(entries(), month);
  if (!t.any || !canFinish(month, now)) return null;
  const goal = goalIn(goals(), month), left = waiting(repeats(), entries(), month).length;
  if (finished().includes(month)) {
    return <div className="finish"><span className="grow"><b>{longMonth(month)} is finished</b><small>+{XP.month + (reached(goal, t) ? XP.goal : 0)} XP{reached(goal, t) ? ', with your goal reached' : ''}. You can still change amounts.</small></span><button className="link" onClick={() => void finish(month, false)}>Undo</button></div>;
  }
  return <div className="finish"><span className="grow"><b>Is everything in for {longMonth(month).split(' ')[0]}?</b><small>{left ? `${left} still to confirm.` : `Finishing it gives you ${XP.month} XP${reached(goal, t) ? `, and ${XP.goal} more for your goal` : ''}.`}</small></span><button className="primary" onClick={() => void finish(month, true)}>Finish month</button></div>;
}

/** The latest amounts of a month, to change one. */
export function Lately({ month, open, most }: { month: Month; open: Open; most: number }) {
  const [all, setAll] = useState(false);
  const list = inMonth(entries(), month).sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at);
  if (!list.length) return <p className="muted">Amounts you add show up here.</p>;
  return (
    <div className="day-list dated">
      {list.slice(0, all ? undefined : most).map((e) => (
        <button key={e.id} onClick={() => open({ kind: 'entry', id: e.id })}><span>{shortDay(e.day)}</span><b className="grow">{categoryName(e.category)}{e.side === 'out' ? '' : `, ${SIDES[e.side].name.toLowerCase()}`}{(e.note || e.total) && <small>{e.note || 'Total changed'}</small>}</b><em>{money(e.cents)}</em></button>
      ))}
      {!all && list.length > most && <button className="link" onClick={() => setAll(true)}>Show all {list.length}</button>}
    </div>
  );
}

export function GoalPart({ now }: { now: Day }) {
  const goal = goalIn(goals(), monthOf(now));
  const [f, setF] = useState<{ kind: Goal['kind']; text: string } | null>(null);
  if (!f) {
    const start = () => setF({ kind: goal?.kind ?? 'invest', text: goal ? typed(goal.cents) : '' });
    if (!goal) return <div className="money-goal"><p className="muted">Choose an amount to invest or to have left over each month.</p><button className="primary" onClick={start}>Set a goal</button></div>;
    const t = totals(entries(), monthOf(now)), at = toward(goal, t);
    return <div className="money-goal"><div className="between"><b>{goalText(goal, money)}</b><button className="link" onClick={start}>Change</button></div><small>{reached(goal, t) ? 'Reached this month.' : `${money(Math.max(0, at))} so far this month.`}</small></div>;
  }
  const n = cents(f.text);
  return (
    <form className="money-goal" onSubmit={(e) => { e.preventDefault(); if (n) { void saveGoal(f.kind, n); setF(null); } }}>
      <div><Segments label="Kind of goal" options={[{ id: 'invest', name: 'Invest' }, { id: 'left', name: 'Left over' }] as const} value={f.kind} onPick={(kind) => setF({ ...f, kind })} /></div>
      <label>Euro a month<input inputMode="decimal" autoFocus value={f.text} onChange={(e) => setF({ ...f, text: e.target.value.replace(/[^0-9.,]/g, '').slice(0, 13) })} /></label>
      <small>{f.kind === 'left' ? 'Left over is what came in, minus what went out and what you invested. ' : ''}This counts from this month on. Earlier months keep the goal they had.</small>
      <div className="form-foot"><button className="primary" disabled={!n}>{n ? `Save ${euro(n)}` : 'Save'}</button><button type="button" className="quiet" onClick={() => setF(null)}>Cancel</button></div>
    </form>
  );
}

const DARK = '#24424a', HALF = '#6d69b0';
export function Months({ y, now, pick }: { y: number; now: Day; pick: (m: Month) => void }) {
  const list = year(entries(), goals(), y, now), hit = list.filter((m) => m.reached).length, aimed = list.filter((m) => m.goal && m.any).length;
  return (
    <>
      <div className="months">
        {list.map((m) => (
          <button key={m.month} disabled={m.later} className={m.month === monthOf(now) ? 'now' : ''} onClick={() => pick(m.month)} aria-label={`${longMonth(m.month)}${m.any ? `, ${money(m.value)}${m.reached ? ', goal reached' : ''}` : ''}`}
            style={{ background: m.reached ? SIDES.invested.colour : m.any && m.goal && m.value > 0 ? HALF : m.any ? DARK : undefined, color: m.reached ? 'var(--ink)' : m.any ? 'var(--text)' : undefined }}>
            <b>{monthName(`${m.month}-01`)}</b><span>{m.any ? money(m.value) : '–'}</span>
          </button>
        ))}
      </div>
      {aimed > 0 && <small>Bright months reached your goal, {hit} of {aimed} so far.</small>}
    </>
  );
}

export function YearChart({ y, now, pick, width: W, height: H }: { y: number; now: Day; pick: (m: Month) => void; width: number; height: number }) {
  const [over, setOver] = useState<number | null>(null);
  const list = year(entries(), goals(), y, now);
  const { max, lines } = scale(Math.max(...list.flatMap((m) => [m.in, m.out, m.invested])));
  const L = 52, B = H - 26, slot = (W - L) / 12, bar = Math.min(16, slot * 0.27);
  const at = (n: number) => B - (n / max) * (B - 10);
  const total = list.reduce((t, m) => ({ in: t.in + m.in, out: t.out + m.out, invested: t.invested + m.invested, left: t.left + m.left }), { in: 0, out: 0, invested: 0, left: 0 });
  const words = (t: typeof total) => `In ${money(t.in)}, out ${money(t.out)}, invested ${money(t.invested)}, ${t.left < 0 ? 'short' : 'left over'} ${money(Math.abs(t.left))}.`;
  return (
    <>
      <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={list.filter((m) => m.any).map((m) => `${longMonth(m.month)}: ${words(m)}`).join(' ')}>
        {lines.map((n) => <g key={n}><line className="gridline" x1={L} x2={W} y1={at(n)} y2={at(n)} />{!hidden && <text x="0" y={at(n) + 4}>{n >= 1_000_000 && n % 100_000 === 0 ? `€${n / 100_000}k` : euro(n)}</text>}</g>)}
        {list.map((m, i) => {
          const x = L + i * slot, mid = x + slot / 2;
          return (
            <g key={m.month} className={m.later ? undefined : 'night-slot'} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} onClick={() => !m.later && pick(m.month)}>
              <rect x={x} y="0" width={slot} height={H} rx="4" fill={over === i && m.any ? '#ffffff0c' : 'transparent'} />
              {([['in', m.in], ['out', m.out], ['invested', m.invested]] as const).map(([side, n], k) => n > 0 && <rect key={side} x={mid + (k - 1.5) * (bar + 1.5)} y={at(n)} width={bar} height={B - at(n)} rx={Math.min(bar / 4, (B - at(n)) / 2)} fill={SIDES[side].colour} />)}
              <text x={mid} y={H - 5} textAnchor="middle">{slot < 40 ? monthName(`${m.month}-01`)[0] : monthName(`${m.month}-01`)}</text>
            </g>
          );
        })}
      </svg>
      <small className="year-words">{over !== null && list[over].any ? <><b>{longMonth(list[over].month)}.</b> {words(list[over])}</> : <><b style={{ color: SIDES.in.colour }}>In</b>, <b style={{ color: SIDES.out.colour }}>out</b> and <b style={{ color: SIDES.invested.colour }}>invested</b> each month. {total.in || total.out || total.invested ? `Together: ${words(total).replace('In', 'in')}` : ''}</>}</small>
    </>
  );
}
