import type { Write } from '../../core/backend';
import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { count, goalText, logOf, long, STATES, type Book, type Goal, type Session, type Target } from './logic';

const MODULE = 'reading';
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const books = () => store.list<Book>(MODULE, 'book', SCHEMA);
export const sessions = () => store.list<Session>(MODULE, 'session', SCHEMA);
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export const bookOf = (id?: string) => books().find((b) => b.id === id);
export const sessionOf = (id?: string) => sessions().find((s) => s.id === id);
export const targetIn = (year: string) => store.list<Target>(MODULE, 'target', SCHEMA).find((t) => t.id === year)?.books;
/** Whether the Today page asks for reading. */
export const onToday = () => store.get<{ on: boolean }>(MODULE, 'setting', 'today')?.on ?? false;
export const setOnToday = (on: boolean) => store.save([record('setting', { id: 'today', on } as { id: string })]);
export const log = () => logOf(books(), sessions());

export function saveBook(b: Omit<Book, 'id' | 'at'> & { id?: string; at?: number }): string {
  const id: string = b.id ?? newId();
  void store.save([record('book', { ...b, id, at: b.at ?? Date.now() } as Book)]);
  return id;
}
export const removeBook = (id: string) => store.save([gone('book', id), ...sessions().filter((s) => s.book === id).map((s) => gone('session', s.id))]);

/** Saves a time of reading, and with it that the book is started or finished. */
export function saveSession(s: (Omit<Session, 'id' | 'at'> & { id?: string; at?: number }) | null, book: Book, finish?: { day: Day; stars?: number }) {
  const state: Book = finish ? { ...book, state: 'finished', finished: finish.day, stars: finish.stars } : book.state === 'want' ? { ...book, state: 'reading' } : book;
  return store.save([...(s ? [record('session', { ...s, id: s.id ?? newId(), at: s.at ?? Date.now() } as Session)] : []), ...(JSON.stringify(state) === JSON.stringify(bookOf(book.id)) ? [] : [record('book', state)])]);
}
export const removeSession = (id: string) => store.save([gone('session', id)]);
export const saveGoal = (minutes: number, pages: number, day: Day = today()) => store.save([record('goal', { id: day, day, minutes, pages } as Goal & { id: string })]);
export const saveTarget = (year: string, n: number) => store.save([record('target', { id: year, books: n } as Target)]);

export const describe: Describe = (kind, id, data) => {
  if (kind === 'goal') return { what: `Reading goal from ${shortDay((data as Goal).day)}`, facts: [goalText(data as Goal)] };
  if (kind === 'target') return { what: `Books in ${id}`, facts: [count((data as Target).books, 'book')] };
  if (kind === 'setting') return { what: 'Reading on Today', facts: [(data as { on: boolean }).on ? 'on' : 'off'] };
  if (kind === 'book') {
    const b = data as Book;
    return { what: `Book ${b.title}`, facts: [b.title, ...(b.author ? [b.author] : []), STATES.find((s) => s.id === b.state)!.name.toLowerCase(), ...(b.pages ? [count(b.pages, 'page')] : []), ...(b.minutes ? [long(b.minutes)] : []), ...(b.stars ? [count(b.stars, 'star')] : []), ...(b.finished ? [`finished ${shortDay(b.finished)}`] : [])] };
  }
  const s = data as Session;
  return { what: `${bookOf(s.book)?.title ?? 'Reading'}, ${shortDay(s.day)}`, facts: [shortDay(s.day), ...(s.page !== undefined ? [`to page ${s.page}`] : []), ...(s.minutes ? [`${long(s.minutes)} ${s.kind === 'listen' ? 'listened' : 'read'}`] : []), ...(s.note ? [`note: ${s.note}`] : [])] };
};
