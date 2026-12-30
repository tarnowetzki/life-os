import { useEffect, useRef } from 'react';
import { settings } from '../core/settings';

/** Left to the browser, which goes back and forward from there. */
const EDGE = 28;
const FAR = 60;
/** A touchpad sends many small steps. This much sideways counts as meant. */
const PAD = 110;
/** Things that are dragged themselves. */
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
    let from: { x: number; y: number; t: number; side: boolean } | null = null;
    let sum = 0, last = 0, spent = false;

    const free = (e: Event) => {
      const el = e.target instanceof Element ? e.target : null;
      return settings.swipe() && !at.current.busy && !!el && !el.closest(OWN) && !scrolls(el) && !document.querySelector('dialog[open]');
    };
    /** 1 is the page to the right, which comes in when the finger goes left. */
    const turn = (by: 1 | -1) => {
      const { order, now, go, say } = at.current, to = order[order.indexOf(now) + by];
      if (!order.includes(now) || !to) return;
      if (unsaved()) return say('Save or clear what you typed first');
      document.documentElement.style.setProperty('--come', `${by * 44}px`);
      document.documentElement.classList.add('swiped');
      go(to);
      setTimeout(() => document.documentElement.classList.remove('swiped'), 400);
    };

    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      from = e.touches.length === 1 && t.clientX > EDGE && t.clientX < innerWidth - EDGE && free(e) ? { x: t.clientX, y: t.clientY, t: e.timeStamp, side: false } : null;
    };
    const move = (e: TouchEvent) => {
      if (!from || from.side) return;
      const x = Math.abs(e.touches[0].clientX - from.x), y = Math.abs(e.touches[0].clientY - from.y);
      if (e.touches.length > 1 || (y > 12 && y * 1.6 > x)) from = null;
      else if (x > 12) from.side = true;
    };
    const end = (e: TouchEvent) => {
      const t = e.changedTouches[0], f = from;
      from = null;
      if (!f?.side || e.timeStamp - f.t > 1500) return;
      const x = t.clientX - f.x;
      if (Math.abs(x) >= FAR && Math.abs(x) > 1.6 * Math.abs(t.clientY - f.y)) turn(x < 0 ? 1 : -1);
    };
    const cancel = () => { from = null; };

    const wheel = (e: WheelEvent) => {
      // One movement ends when nothing came in for a moment, because a touchpad keeps rolling after the fingers left.
      if (e.timeStamp - last > 180) { sum = 0; spent = false; }
      last = e.timeStamp;
      if (spent || e.ctrlKey || e.shiftKey || !free(e)) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { sum = 0; return; }
      sum += e.deltaX * (e.deltaMode ? 16 : 1);
      if (Math.abs(sum) < PAD) return;
      spent = true;
      turn(sum > 0 ? 1 : -1);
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
    addEventListener('touchmove', move, quiet);
    addEventListener('touchend', end, quiet);
    addEventListener('touchcancel', cancel, quiet);
    addEventListener('wheel', wheel, quiet);
    addEventListener('keydown', key);
    addEventListener('input', note, true);
    addEventListener('click', press, true);
    return () => {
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
