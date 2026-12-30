import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { settings } from '../core/settings';

const TIME = 340;
export const calm = () => !settings.effects() || matchMedia('(prefers-reduced-motion: reduce)').matches;
const current = () => document.querySelector<HTMLElement>('main[data-page]:not([inert])');
/** Where an element is right now, also halfway through a movement. */
const shift = (el: Element) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;

/** Runs something heavy once no page is moving, so that it can't make the movement stutter. Gives back a way to call it off. */
export function whenStill(run: () => void) {
  let id = 0;
  const look = () => { id = window.setTimeout(() => (document.querySelector('.sliding') ? look() : run()), 60); };
  if (calm()) run();
  else look();
  return () => clearTimeout(id);
}

/** Moves the page along with the fingers. */
export function follow(x: number) {
  const el = current();
  // While pages are still sliding, the next one takes over from where they are.
  if (!el || calm() || el.parentElement!.classList.contains('sliding')) return;
  for (const a of el.getAnimations()) a.cancel();
  el.style.willChange = 'transform';
  el.style.transform = `translateX(${x}px)`;
}
/** Lets go of it without going to another page. */
export function settle() {
  const el = current();
  if (!el?.style.transform) return;
  const from = shift(el);
  el.style.transform = el.style.willChange = '';
  el.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}

interface Page { id: string; node: ReactNode }
interface State {
  id: string;
  /** Slid in, so its cards don't fade in on top of that. */
  slid: boolean;
  dir: number;
  leaving?: Page & { top: number };
}

/** Shows a page. Another one in `order` slides in from its side, while the old one slides out. Anything else just fades in. */
export function Pages({ id, order, children }: { id: string; order: string[]; children: ReactNode }) {
  const [s, set] = useState<State>({ id, slid: false, dir: 0 });
  const last = useRef<ReactNode>(children);
  const box = useRef<HTMLDivElement>(null);
  let now = s;
  if (id !== s.id) {
    const from = order.indexOf(s.id), to = order.indexOf(id);
    const dir = from < 0 || to < 0 || calm() ? 0 : Math.sign(to - from);
    now = { id, slid: !!dir, dir, leaving: dir ? { id: s.id, node: last.current, top: window.scrollY } : undefined };
    set(now);
  }
  useLayoutEffect(() => { last.current = children; });
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return void (first.current = false);
    window.scrollTo(0, 0);
    const [el, old] = ['main:not([inert])', 'main[inert]'].map((q) => box.current!.querySelector<HTMLElement>(q));
    if (!el || !old || !s.dir) return;
    const wide = document.documentElement.clientWidth, x = shift(old);
    // Coming back to a page that was still leaving goes on from where it was.
    const start = shift(el) || s.dir * wide + x;
    for (const m of [el, old]) { for (const a of m.getAnimations()) a.cancel(); m.style.transform = ''; m.style.willChange = 'transform'; }
    const how = { duration: TIME, easing: 'cubic-bezier(.22, .8, .24, 1)', fill: 'both' as const };
    const out = old.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${-s.dir * wide}px)` }], how);
    const come = el.animate([{ transform: `translateX(${start}px)` }, { transform: 'none' }], how);
    come.onfinish = () => {
      come.cancel();
      out.cancel();
      el.style.willChange = '';
      set((n) => (n.id === s.id ? { ...n, leaving: undefined } : n));
    };
  }, [s.id]);
  const { leaving } = now;
  return (
    <div className={`pages ${leaving ? 'sliding' : ''}`} ref={box}>
      <main key={id} data-page={id} className={now.slid ? 'slid' : undefined}>{children}</main>
      {leaving && leaving.id !== id && <main key={leaving.id} data-page={leaving.id} inert className="slid leaving" style={{ top: -leaving.top }}>{leaving.node}</main>}
    </div>
  );
}
