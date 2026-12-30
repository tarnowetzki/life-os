/** How far a push has to go, in pixels. */
export const PAD = 90;
/** Speed is taken over this many milliseconds, because single steps come unevenly. */
const SPAN = 50;
/** Nothing for this long means the fingers and the rolling have stopped. */
const STOP = 120;
/** Drawing the new page can hold up the steps, so right after a turn a gap means nothing, and neither does the speed around it. */
const BUSY = 300, HELD = 45;

export type Told = { is: 'pull'; x: number } | { is: 'turn'; by: 1 | -1 } | { is: 'let go' } | null;

/**
 * Makes swipes out of the steps a touchpad sends. It never says when the fingers leave, and keeps rolling for a second or
 * more, slower and slower. So after a swipe, only a push that is clearly faster than the rolling, or goes the other way,
 * is a new one. Waiting for the rolling to end would ignore everyone who swipes twice in a row.
 */
export function pad() {
  let mode: 'rest' | 'push' | 'roll' | 'scroll' = 'rest';
  let sum = 0, down = 0, last = -1e9, turned = 0, side = 1, peak = 0, low = 0, part = 0, from = 0;
  const push = (start: number) => { mode = 'push'; sum = start; down = 0; };
  const stopped = (t: number) => t - last > STOP && !(mode === 'roll' && t - turned < BUSY);
  return {
    /** Whether the next step would begin something new. */
    resting: (t: number) => mode === 'rest' || stopped(t),
    rest: () => { mode = 'rest'; },
    step(dx: number, dy: number, t: number): Told {
      const y = Math.abs(dy);
      if (stopped(t)) mode = 'rest';
      const gap = t - last;
      last = t;
      if (mode === 'roll') {
        if (dx * side < -4) push(0);
        else if (gap > HELD) {
          part = 0;
          from = t;
          return null;
        } else {
          part += Math.abs(dx);
          const time = t - from;
          if (time < SPAN) return null;
          const speed = part / time, start = part;
          part = 0;
          from = t;
          const again = low < peak * 0.6 && speed > low * 1.5 + 0.35 && t - turned > 150;
          peak = Math.max(peak, speed);
          low = Math.min(low, speed);
          if (!again) return null;
          push(side * Math.min(start, PAD / 2) - dx);
        }
      } else if (mode === 'scroll') {
        if (Math.abs(dx) < 8 || Math.abs(dx) < y * 2) return null;
        push(0);
      } else if (mode === 'rest') {
        if (!dx && !y) return null;
        push(0);
      }
      sum += dx;
      down += y;
      if (down > Math.abs(sum) && down > 6) { mode = 'scroll'; return { is: 'let go' }; }
      if (Math.abs(sum) < PAD) return Math.abs(sum) > 4 ? { is: 'pull', x: -sum } : null;
      mode = 'roll';
      side = sum > 0 ? 1 : -1;
      turned = from = t;
      part = peak = 0;
      low = Infinity;
      return { is: 'turn', by: side as 1 | -1 };
    },
  };
}
