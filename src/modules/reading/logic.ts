import { addDays, daysBetween, monthName, shortDay, toDate, weekStart, type Day } from '../../core/dates';

export type Kind = 'book' | 'audio' | 'both';
export type State = 'reading' | 'want' | 'finished';
export interface Book {
  id: string;
  title: string;
  author: string;
  kind: Kind;
  /** How long it is, in pages and in minutes to listen to. Both can be unknown. */
  pages?: number;
  minutes?: number;
  /** Where someone already was when they added it. */
  startPage?: number;
  startMinutes?: number;
  state: State;
  at: number;
  finished?: Day;
  /** 1 to 5, or nothing. */
  stars?: number;
}
/** One time of reading or listening. How many pages it was follows from the time before it. */
export interface Session {
  id: string;
  book: string;
  day: Day;
  at: number;
  kind: 'read' | 'listen';
  /** The page reached. */
  page?: number;
  minutes?: number;
  note: string;
}
/** Reaching either one is enough. Zero means that one doesn't count. */
export interface Goal {
  day: Day;
  minutes: number;
  pages: number;
}
export interface Target {
  id: string;
  books: number;
}

export const FIRST_GOAL = { minutes: 15, pages: 10 };
export const XP = { goal: 10, finished: 25 };
export const KINDS: { id: Kind; name: string }[] = [{ id: 'book', name: 'Book' }, { id: 'audio', name: 'Audiobook' }, { id: 'both', name: 'Both' }];
export const STATES: { id: State; name: string }[] = [{ id: 'reading', name: 'Reading' }, { id: 'want', name: 'Want to' }, { id: 'finished', name: 'Finished' }];
/** Minutes a page takes until someone's own pace is known. */
const PACE = 1.5;

const COVERS = ['#e0a96b', '#d98a6a', '#7cae7a', '#6b87c9', '#c77b7b', '#c9b26b', '#a986c4', '#62a9ae'];
export const coverOf = (title: string) => COVERS[[...title.toLowerCase()].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % COVERS.length];
export const letterOf = (title: string) => (title.replace(/^(the|an?)\s+(?=\S)/i, '').match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
export const long = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(Math.round(m) / 60)} h${Math.round(m) % 60 ? ` ${String(Math.round(m) % 60).padStart(2, '0')}` : ''}`);
export const count = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : `${one}s`}`;

export const inOrder = (list: Session[]) => [...list].sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at || a.id.localeCompare(b.id));

export interface Place {
  page: number;
  minutes: number;
  /** From 0 to 1, or nothing while the length isn't known. */
  part?: number;
}
export interface Step extends Session {
  from: number;
  pages: number;
  after: Place;
}
/** Goes through a book from the start, so that adding or changing an older entry sorts itself out. */
export function walk(b: Book, sessions: Session[]): Step[] {
  let place = start(b);
  return inOrder(sessions.filter((s) => s.book === b.id)).map((s) => {
    const from = place.page;
    const next = { ...place };
    if (s.kind === 'read' && s.page !== undefined) {
      next.page = Math.max(place.page, b.pages ? Math.min(s.page, b.pages) : s.page);
      // Someone who also listens is as far in the recording as on paper.
      if (b.pages && b.minutes && b.kind === 'both') next.minutes = Math.max(place.minutes, Math.round((next.page / b.pages) * b.minutes));
    }
    if (s.kind === 'listen') {
      next.minutes = place.minutes + (s.minutes ?? 0);
      if (b.minutes) next.minutes = Math.min(next.minutes, b.minutes);
      if (b.pages && b.minutes && b.kind === 'both') next.page = Math.max(place.page, Math.round((next.minutes / b.minutes) * b.pages));
    }
    next.part = partOf(b, next);
    const pages = s.kind === 'read' ? next.page - from : 0;
    place = next;
    return { ...s, from, pages, after: next };
  });
}
function partOf(b: Book, p: Place): number | undefined {
  const parts = [...(b.pages && b.kind !== 'audio' ? [p.page / b.pages] : []), ...(b.minutes && b.kind !== 'book' ? [p.minutes / b.minutes] : [])];
  return parts.length ? Math.min(1, Math.max(...parts)) : undefined;
}
export function start(b: Book): Place {
  const p = { page: b.startPage ?? 0, minutes: b.startMinutes ?? 0 };
  return { ...p, part: partOf(b, p) };
}
/** Where someone is in a book, or was before a certain entry or at the end of a day. */
export function placeAt(b: Book, sessions: Session[], until?: Day, except?: string): Place {
  const before = sessions.filter((s) => s.book === b.id && s.id !== except && (!until || s.day <= until));
  return walk(b, before).at(-1)?.after ?? start(b);
}
export function howFar(b: Book, p: Place): string {
  if (b.kind === 'audio') return b.minutes ? `${long(p.minutes)} of ${long(b.minutes)}` : `${long(p.minutes)} listened`;
  return b.pages ? `${p.page} of ${b.pages}` : p.page ? `Page ${p.page}` : 'Not started yet';
}
/** The day a book should be finished at the speed of the last two weeks. */
export function doneBy(b: Book, sessions: Session[], now: Day): Day | null {
  const steps = walk(b, sessions).filter((s) => s.day <= now), since = addDays(now, -13);
  const lately = steps.filter((s) => s.day >= since);
  const at = steps.at(-1)?.after.part;
  if (at === undefined || at >= 1 || new Set(lately.map((s) => s.day)).size < 2) return null;
  const from = steps.filter((s) => s.day < since).at(-1)?.after.part ?? start(b).part ?? 0;
  const speed = (at - from) / (steps[0].day < since ? 14 : daysBetween(lately[0].day, now) + 1);
  const days = speed > 0 ? Math.ceil((1 - at) / speed - 1e-6) : Infinity;
  return days <= 366 ? addDays(now, days) : null;
}

export interface Log {
  steps: Step[];
  /** Minutes a page usually takes this person. */
  pace: number;
}
/** Every session of every book, with its pages worked out. */
export function logOf(books: Book[], sessions: Session[]): Log {
  const steps = inOrder(books.flatMap((b) => walk(b, sessions))) as Step[];
  const timed = steps.filter((s) => s.pages && s.minutes);
  const pages = timed.reduce((t, s) => t + s.pages, 0);
  return { steps, pace: pages >= 20 ? timed.reduce((t, s) => t + s.minutes!, 0) / pages : PACE };
}
/** Pages an hour, once there is enough to say so. */
export function perHour(log: Log): number | null {
  const timed = log.steps.filter((s) => s.pages && s.minutes);
  return timed.length >= 3 && timed.reduce((t, s) => t + s.pages, 0) >= 20 ? Math.round(60 / log.pace) : null;
}
export function amounts(log: Log, inside: (day: Day) => boolean) {
  const t = { read: 0, guessed: 0, listened: 0, pages: 0 };
  for (const s of log.steps) {
    if (!inside(s.day)) continue;
    t.pages += s.pages;
    if (s.kind === 'listen') t.listened += s.minutes ?? 0;
    else if (s.minutes) t.read += s.minutes;
    else t.guessed += s.pages * log.pace;
  }
  return { ...t, guessed: Math.round(t.guessed) };
}
export type Amounts = ReturnType<typeof amounts>;
export const allOf = (a: Amounts) => a.read + a.guessed + a.listened;

export const goalOn = (goals: Goal[], day: Day): Pick<Goal, 'minutes' | 'pages'> =>
  goals.filter((g) => g.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1) ?? FIRST_GOAL;
export const goalText = (g: Pick<Goal, 'minutes' | 'pages'>) => [g.minutes && count(g.minutes, 'minute'), g.pages && count(g.pages, 'page')].filter(Boolean).join(' or ');
/** How much of a day's goal was done, where 1 is reached. Only what was really logged counts, not the guesses. */
export function share(log: Log, goals: Goal[], day: Day): number {
  const a = amounts(log, (d) => d === day), g = goalOn(goals, day);
  return Math.max(g.minutes ? (a.read + a.listened) / g.minutes : 0, g.pages ? a.pages / g.pages : 0);
}
export const finishedIn = (books: Book[], y: string) => books.filter((b) => b.state === 'finished' && b.finished?.startsWith(y)).sort((a, b) => b.finished!.localeCompare(a.finished!) || b.at - a.at);

/** Books read before they were added here are welcome on the shelf, but earn nothing. */
export function xp(books: Book[], sessions: Session[], goals: Goal[], now: Day): number {
  const log = logOf(books, sessions);
  const days = [...new Set(log.steps.map((s) => s.day))].filter((d) => d <= now && share(log, goals, d) >= 1).length;
  const used = new Set(sessions.map((s) => s.book));
  return days * XP.goal + books.filter((b) => b.state === 'finished' && b.finished && b.finished <= now && used.has(b.id)).length * XP.finished;
}

export type Range = 'weeks' | 'month' | 'year';
export const DAYS = { weeks: 14, month: 30, year: 365 };
export interface Bar extends Amounts {
  key: string;
  label: string;
  name: string;
  day?: Day;
}
export function bars(log: Log, now: Day, range: Range): Bar[] {
  if (range === 'year') {
    const [y, m] = now.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(y, m - 12 + i, 1, 12), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return { key, label: monthName(`${key}-01`), name: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), ...amounts(log, (x) => x.startsWith(key) && x <= now) };
    });
  }
  return Array.from({ length: DAYS[range] }, (_, i) => {
    const day = addDays(now, i - DAYS[range] + 1), left = DAYS[range] - 1 - i;
    return { key: day, day, label: left === 0 ? 'Today' : left % (range === 'weeks' ? 4 : 7) === 0 ? shortDay(day) : '', name: day === now ? 'Today' : shortDay(day), ...amounts(log, (x) => x === day) };
  });
}
/** Lines at round times above the highest bar. */
export function scale(highest: number) {
  const step = [10, 15, 30, 60, 120, 300, 600, 1200, 3000].find((s) => highest / s <= 4) ?? 6000;
  const max = Math.max(1, Math.ceil(highest / step)) * step;
  return { max, lines: Array.from({ length: max / step }, (_, i) => (i + 1) * step) };
}
/** Five whole weeks, up to this one. */
export const calendar = (now: Day): Day[] => Array.from({ length: 35 }, (_, i) => addDays(weekStart(now), i - 28));
export const weekdayLetter = (day: Day) => toDate(day).toLocaleDateString('en-GB', { weekday: 'narrow' });
