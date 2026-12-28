import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { RANKS } from '../core/ranks';

/** A panel with lit corners and a soft light that follows the pointer. */
export function Panel({ title, side, className = '', children }: { title?: string; side?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section
      className={`panel ${className}`}
      aria-label={title}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
    >
      {(title || side) && (
        <header className="panel-head">
          {title && <h2>{title}</h2>}
          {side && <div className="muted">{side}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export const Bar = ({ percent, colour }: { percent: number; colour?: string }) => (
  <div className="bar"><div style={{ width: `${percent}%`, background: colour }} /></div>
);

export function Tick({ on, colour }: { on: boolean; colour?: string }) {
  return (
    <span className={`tick ${on ? 'on' : ''}`} style={{ '--c': colour } as CSSProperties}>
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8.5L6.6 12L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><span /></button>
  );
}

export function RankBadge({ metal, size }: { metal: (typeof RANKS)[number]; size: number }) {
  const { light, mid, dark } = metal;
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <path d="M60 9L103 33L86 45L60 30Z" fill={mid} />
      <path d="M60 9L17 33L34 45L60 30Z" fill={light} />
      <path d="M17 33V87L34 75V45Z" fill={mid} />
      <path d="M103 33V87L86 75V45Z" fill={dark} />
      <path d="M17 87L60 111V90L34 75Z" fill={dark} />
      <path d="M103 87L60 111V90L86 75Z" fill={mid} />
      <path d="M60 33L83 46.5V73.5L60 87L37 73.5V46.5Z" fill="#0a1b20" stroke={light} />
      <path d="M60 42L66 54L78 60L66 66L60 78L54 66L42 60L54 54Z" fill={light} />
    </svg>
  );
}

export function Dialog({ title, big, onClose, children }: { title: string; big?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={big ? 'big-dialog' : undefined} aria-label={title} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-body">
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** Deleting takes two clicks. */
export const Remove = ({ sure, ask, go, text }: { sure: boolean; ask: () => void; go: () => void; text: string }) =>
  sure
    ? <button type="button" className="danger" onClick={go}>Delete it and {text}</button>
    : <button type="button" className="quiet" onClick={ask}>Delete</button>;
