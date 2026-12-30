import { useEffect, useRef, useState } from 'react';
import { settings } from '../../core/settings';
import { whenStill } from '../../ui/Pages';
import { draw } from './figure';
import type { Muscle } from './logic';
import { Body } from './parts';

/** The turning body. Devices that can't show it get the flat drawing instead. */
export function Body3D({ label, heat, flat, over, onOver, facing, xray = false, grow = 0, height = 460 }: {
  label: string; heat: (m: Muscle) => number; flat: (m: Muscle) => string;
  over: Muscle | null; onOver: (m: Muscle | null) => void; facing: Muscle | null; xray?: boolean; grow?: number; height?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const body = useRef<ReturnType<typeof draw>>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [picked, setPicked] = useState<Muscle | null>(null);
  const moving = settings.effects() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const look = { heat, over: over ?? picked, facing, xray, grow, moving };
  const say = useRef(onOver);
  say.current = onOver;
  const latest = useRef(look);
  latest.current = look;
  useEffect(() => {
    let kept: Muscle | null = null;
    const off = whenStill(() => {
      body.current = draw(canvas.current!, latest.current, {
        ready: () => setState('ready'), failed: () => setState('failed'),
        over: (m) => say.current(m ?? kept),
        pick: (m) => { kept = m; setPicked(m); say.current(m); },
      });
      if (!body.current) setState('failed');
    });
    return () => { off(); body.current?.stop(); body.current = null; };
    // It is made once. Everything that changes later goes through `set` below.
  }, []);
  useEffect(() => { body.current?.set(look); });
  if (state === 'failed') return <Body label={label} colour={flat} over={over} onOver={onOver} height={330} />;
  return (
    <div className="body-3d" style={{ height }}>
      <canvas ref={canvas} role="img" aria-label={`Body. ${label}`} />
      {state === 'loading' && <span className="muted">Loading the body</span>}
    </div>
  );
}

/** The licence of the model asks for this wherever it is shown. */
export const Credit = () => (
  <small className="credit">3D anatomy: BodyParts3D © The Database Center for Life Science, via open-anatomy-3d (github.com/MervinR07/open-anatomy-3d), CC BY 4.0 (creativecommons.org/licenses/by/4.0). Simplified and recoloured for Life OS.</small>
);
