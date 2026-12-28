/** Days are plain "YYYY-MM-DD" text in local time, so they never shift with time zones. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): Day => toDay(new Date());

/** Midday keeps clock changes from pushing a date into its neighbour. */
export const toDate = (day: Day): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const addDays = (day: Day, n: number): Day => {
  const d = toDate(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
};

export const daysBetween = (from: Day, to: Day): number =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);

/** 1 is Monday, 7 is Sunday. */
export const weekday = (day: Day): number => toDate(day).getDay() || 7;
export const weekStart = (day: Day): Day => addDays(day, 1 - weekday(day));

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const longDay = (day: Day): string =>
  toDate(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDay = (day: Day): string =>
  toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const monthName = (day: Day): string => toDate(day).toLocaleDateString('en-GB', { month: 'short' });

/** A moment in words, from milliseconds since 1970. */
export const when = (at: number): string => {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${toDay(d) === today() ? 'today' : shortDay(toDay(d))}, ${time}`;
};
