import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Dialog } from '../../ui/parts';
import { addExercise, exercises } from './data';
import { BODY, cap, LABELS, MUSCLES, type Kind, type Label, type Muscle } from './logic';

export const KINDS: Record<Kind, { name: string; colour: string }> = {
  weights: { name: 'Weights', colour: '#1fa593' },
  cardio: { name: 'Cardio', colour: '#e0703c' },
  sport: { name: 'Sport', colour: '#8186f0' },
};
/** From nothing to a lot. */
export const SHADES = ['#234249', '#2f6f6b', '#4bad9d', '#c9fff2'];

/** A row of buttons where one is on. */
export function Segments<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly { id: T; name: string }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o.id} className="pill" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.name}</button>)}
    </div>
  );
}

export const Trend = ({ label }: { label: Label }) => (
  <span className="trend"><i aria-hidden="true" style={{ color: LABELS[label].colour }}>{LABELS[label].mark}</i>{LABELS[label].name}</span>
);

/** Front and back of the body. The drawing holds the right half, and the left is its mirror. */
export function Body({ label, colour, height = 290, over, onOver }: { label: string; colour: (m: Muscle) => string; height?: number; over: Muscle | null; onOver: (m: Muscle | null) => void }) {
  const side = (name: 'front' | 'back') => {
    const half = (
      <>
        <path d={BODY.outline} fill="#17353c" />
        {(Object.entries(BODY[name]) as [Muscle, string][]).map(([m, d]) => (
          <path key={m} className="muscle" d={d} fill={colour(m)} stroke={over === m ? '#fff' : '#0a1b20'} strokeWidth="1.3" onMouseEnter={() => onOver(m)} onMouseLeave={() => onOver(null)} />
        ))}
      </>
    );
    return (
      <svg viewBox="22 4 156 400" role="img" aria-label={`${cap(name)} of the body. ${label}`} style={{ height }}>
        <ellipse cx="100" cy="31" rx="17" ry="22" fill="#17353c" />
        {half}
        <g transform="translate(200 0) scale(-1 1)">{half}</g>
      </svg>
    );
  };
  return <div className="body-map">{side('front')}{side('back')}</div>;
}

/** Turns what was typed into a number the app can read, with either kind of decimal mark. */
const clean = (text: string, whole?: boolean) => (whole ? text.replace(/\D/g, '').slice(0, 3) : text.replace(',', '.').replace(/[^0-9.]/g, '').slice(0, 6));
export const num = (text: string) => parseFloat(text) || 0;

export function Stepper({ id, label, value, step, whole, disabled, onChange, onEnter }: { id?: string; label: string; value: string; step: number; whole?: boolean; disabled?: boolean; onChange: (v: string) => void; onEnter?: () => void }) {
  const by = (n: number) => onChange(String(Math.round(Math.max(0, num(value) + n) * 100) / 100));
  return (
    <div className="num">
      <button type="button" aria-label={`Less, ${label}`} disabled={disabled} onClick={() => by(-step)}>−</button>
      <input
        id={id} aria-label={label} inputMode="decimal" value={value} disabled={disabled}
        onChange={(e) => onChange(clean(e.target.value, whole))}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }}
      />
      <button type="button" aria-label={`More, ${label}`} disabled={disabled} onClick={() => by(step)}>+</button>
    </div>
  );
}

/** A box that saves when you leave it or press Enter, so half-typed text is never stored. */
export function Field({ label, value, className, whole, max, onSave }: { label: string; value: string; className?: string; whole?: boolean; max?: number; onSave: (v: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const leave = () => {
    if (text !== null && text.trim() && text !== value) onSave(text.trim());
    setText(null);
  };
  return (
    <input
      aria-label={label} className={className} maxLength={max} inputMode={whole ? 'numeric' : undefined} value={text ?? value}
      onChange={(e) => setText(whole ? clean(e.target.value, true) : e.target.value)}
      onFocus={(e) => whole && e.target.select()}
      onBlur={leave}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

export interface Hit {
  key: string;
  name: string;
  note: string;
  pick: () => void;
}
/** A text box with a list under it. Enter takes the first line. */
export function Suggest({ label, hint, value, hits, onType, onFocus, onBlur, onEscape, autoFocus, children }: {
  label: string; hint: string; value: string; hits: Hit[]; autoFocus?: boolean; children?: ReactNode;
  onType: (v: string) => void; onFocus?: () => void; onBlur?: () => void; onEscape: () => void;
}) {
  const id = useId();
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && hits[0]) {
      e.preventDefault();
      hits[0].pick();
    }
    if (e.key === 'Escape') onEscape();
  };
  return (
    <div className="suggest">
      <input aria-label={label} aria-controls={id} placeholder={hint} value={value} autoFocus={autoFocus} maxLength={40} onChange={(e) => onType(e.target.value)} onFocus={(e) => { e.target.select(); onFocus?.(); }} onBlur={onBlur} onKeyDown={key} />
      {hits.length > 0 && (
        <div className="suggest-list" id={id}>
          {/* Keeps the box focused, so leaving it doesn't close the list before the click lands. */}
          {hits.map((h) => <button type="button" key={h.key} onMouseDown={(e) => e.preventDefault()} onClick={h.pick}><span>{h.name}</span><span className="muted">{h.note}</span></button>)}
        </div>
      )}
      {children}
    </div>
  );
}

export function FindExercise({ hint, have, autoFocus, onPick, onClose }: { hint: string; have: string[]; autoFocus?: boolean; onPick: (id: string) => void; onClose?: () => void }) {
  const [text, setText] = useState('');
  const [mine, setMine] = useState<string | null>(null);
  const query = text.trim().toLowerCase();
  const all = exercises();
  const type = (t: string) => {
    setText(t);
    setMine(null);
  };
  const pick = (id: string) => {
    type('');
    onPick(id);
  };
  const starts = (name: string) => (name.toLowerCase().startsWith(query) ? 0 : 1);
  const hits: Hit[] = !query || mine ? [] : all
    .filter((e) => !have.includes(e.id) && query.split(/\s+/).every((w) => `${e.name} ${e.main}`.toLowerCase().includes(w)))
    .sort((a, b) => starts(a.name) - starts(b.name))
    .slice(0, 6)
    .map((e) => ({ key: e.id, name: e.name, note: cap(e.main), pick: () => pick(e.id) }));
  if (query && !mine && !all.some((e) => e.name.toLowerCase() === query)) hits.push({ key: 'own', name: `Add "${text.trim()}" as my own`, note: '', pick: () => setMine(cap(text.trim())) });
  return (
    <Suggest label="Add an exercise" hint={hint} value={text} hits={hits} autoFocus={autoFocus} onType={type} onEscape={() => { type(''); onClose?.(); }}>
      {mine && (
        <div className="suggest-list pad">
          <p>Which muscle does {mine} train most?</p>
          <div className="choices">{MUSCLES.map((m) => <button type="button" key={m} onClick={() => pick(addExercise(mine, m))}>{cap(m)}</button>)}</div>
        </div>
      )}
    </Suggest>
  );
}

export function Ask({ title, text, yes, onYes, onClose }: { title: string; text: string; yes: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="form-foot">
        <button type="button" className="primary" onClick={() => { onYes(); onClose(); }}>{yes}</button>
        <button type="button" className="quiet" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}
