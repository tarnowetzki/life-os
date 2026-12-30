import { useEffect, useRef } from 'react';
import { settings } from '../core/settings';
import { pad } from './pad';
import { follow, settle } from './Pages';

/** Left to the browser, which goes back and forward from there. */
const EDGE = 28;
const FAR = 60;
/** Dragged with a finger themselves. Two fingers on a touchpad don't drag, so there they are no obstacle. */
const scrolls = (el: Element | null): boolean => !!el && ((el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX) && el !== document.documentElement) || scrolls(el.parentElement));
const OWN = 'dialog, canvas, input[type=range], input:focus, textarea:focus, .orbit, .line-day, .finder';

/** What was typed on this page and isn't saved, which another page would throw away. The workout keeps its own. */
const typed = new Set<HTMLInputElement | HTMLTextAreaElement>();
const unsaved = () => [...typed].some((e) => e.isConnected && e.value !== '' && !e.closest('[data-kept]'));

interface Swipe {
  /** The pages from left to right. */
  order: string[];
  now: string;
  go: (to: string) => void;
  say: (text: string) => void;
  /** Something is open that has to be closed first. */
  busy?: boolean;
}

/** Changes pages by swiping sideways, with a finger or with two on a touchpad. Ctrl+Tab does the same on a keyboard. */
export function useSwipe(swipe: Swipe) {
  const at = useRef(swipe);
  at.current = swipe;
  useEffect(() => typed.clear(), [swipe.now]);
  useEffect(() => {
    const free = (e: Event, own = '') => {
      const el = e.target instanceof Element ? e.target : null;
      return settings.swipe() && !at.current.busy && !!el && !(own && el.closest(own)) && !scrolls(el) && !document.querySelector('dialog[open]');
    };
    const next = (by: number) => { const { order, now } = at.current; return order.includes(now) ? order[order.indexOf(now) + by] : undefined; };
    /** 1 is the page to the right, which comes in when the fingers go left. */
    const turn = (by: number) => {
      const to = next(by);
      if (to && !unsaved()) return at.current.go(to);
      settle();
      if (to) at.current.say('Save or clear what you typed first');
    };
    /** At the first and last page there is nothing to pull in, so it gives way only a little. */
    const pull = (x: number) => follow(next(x < 0 ? 1 : -1) ? x : x / 5);

    let from: { x: number; y: number; t: number; side: boolean } | null = null;
    const start = (e: TouchEvent) => {
      if (from?.side) settle();
      const t = e.touches[0];
      from = e.touches.length === 1 && t.clientX > EDGE && t.clientX < innerWidth - EDGE && free(e, OWN) ? { x: t.clientX, y: t.clientY, t: e.timeStamp, side: false } : null;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const x = e.touches[0].clientX - from.x, y = Math.abs(e.touches[0].clientY - from.y);
      if (!from.side) {
        if (e.touches.length > 1 || (y > 10 && y * 1.4 > Math.abs(x))) from = null;
        else if (Math.abs(x) > 10) from.side = true;
      }
      if (!from?.side) return;
      // From here on it is a swipe, so the page must not scroll as well.
      if (e.cancelable) e.preventDefault();
      pull(x);
    };
    const end = (e: TouchEvent) => {
      const f = from;
      from = null;
      if (!f?.side) return;
      const x = e.changedTouches[0].clientX - f.x, speed = Math.abs(x) / Math.max(1, e.timeStamp - f.t);
      if (Math.abs(x) >= FAR || (Math.abs(x) > 24 && speed > 0.4)) turn(x < 0 ? 1 : -1);
      else settle();
    };
    const cancel = () => { if (from?.side) settle(); from = null; };

    const steps = pad();
    let idle = 0;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey) return;
      if (steps.resting(e.timeStamp) && !free(e)) return;
      const k = e.deltaMode ? 16 : 1, told = steps.step(e.deltaX * k, e.deltaY * k, e.timeStamp);
      if (!told) return;
      clearTimeout(idle);
      if (told.is === 'turn') return turn(told.by);
      if (told.is === 'let go') return settle();
      pull(told.x);
      idle = window.setTimeout(() => { steps.rest(); settle(); }, 140);
    };

    const note = (e: Event) => { const el = e.target; if ((el instanceof HTMLInputElement && !['range', 'checkbox', 'radio'].includes(el.type)) || el instanceof HTMLTextAreaElement) typed.add(el); };
    const key = (e: KeyboardEvent) => {
      const by = !e.ctrlKey || e.altKey ? 0 : e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      if (!at.current.busy && !document.querySelector('dialog[open]')) turn(by);
    };
    // Plus and minus change a number without anything being typed.
    const press = (e: Event) => { const el = e.target instanceof Element && e.target.closest('.num button')?.parentElement?.querySelector('input'); if (el) typed.add(el); };

    const quiet = { passive: true };
    addEventListener('touchstart', start, quiet);
    addEventListener('touchmove', move, { passive: false });
    addEventListener('touchend', end, quiet);
    addEventListener('touchcancel', cancel, quiet);
    addEventListener('wheel', wheel, quiet);
    addEventListener('keydown', key);
    addEventListener('input', note, true);
    addEventListener('click', press, true);
    return () => {
      clearTimeout(idle);
      removeEventListener('touchstart', start);
      removeEventListener('touchmove', move);
      removeEventListener('touchend', end);
      removeEventListener('touchcancel', cancel);
      removeEventListener('wheel', wheel);
      removeEventListener('keydown', key);
      removeEventListener('input', note, true);
      removeEventListener('click', press, true);
    };
  }, []);
}
