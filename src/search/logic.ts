/** A place to go or a thing to do. */
export interface Entry {
  id: string;
  name: string;
  /** Other words someone may type for it. */
  words?: string;
  /** Things you use often come first among equals. */
  weight?: number;
}
const flat = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Every typed word has to start a word of the name or its other words. Names count more than other words. */
export function find<T extends Entry>(all: T[], text: string, most = 8): T[] {
  const typed = flat(text).split(/\s+/).filter(Boolean);
  if (!typed.length) return [];
  const score = (e: Entry) => {
    const name = flat(e.name), names = name.split(/[^\p{L}\p{N}]+/u), more = flat(e.words ?? '').split(/\s+/);
    let n = name === typed.join(' ') ? 100 : name.startsWith(typed.join(' ')) ? 50 : 0;
    for (const t of typed) {
      if (names.some((w) => w.startsWith(t))) n += 10;
      else if (more.some((w) => w.startsWith(t))) n += 4;
      else return 0;
    }
    return n + (e.weight ?? 0);
  };
  return all.map((e) => ({ e, n: score(e) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.e.name.localeCompare(b.e.name)).slice(0, most).map((x) => x.e);
}

export type Quick =
  | { kind: 'water'; ml: number }
  | { kind: 'weight'; kg: number }
  | { kind: 'task'; name: string }
  | { kind: 'focus'; minutes: number; label: string };
const amount = (t: string) => Number(t.replace(',', '.'));
/** Reads something to log, such as "water 500", "weight 78.4", "focus 50 thesis" or "todo buy oats". It is shown first and saved on Enter. */
export function quick(text: string): Quick | null {
  const t = text.trim();
  let m = /^water\s+(\d+(?:[.,]\d+)?)\s*(ml|l)?$/i.exec(t);
  if (m) {
    // "0.5" and "2" can only mean litres.
    const n = amount(m[1]), ml = Math.round(m[2]?.toLowerCase() === 'l' || (!m[2] && n <= 5) ? n * 1000 : n);
    return ml >= 10 && ml <= 5000 ? { kind: 'water', ml } : null;
  }
  m = /^weight\s+(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i.exec(t);
  if (m) {
    const kg = Math.round(amount(m[1]) * 10) / 10;
    return kg >= 20 && kg <= 400 ? { kind: 'weight', kg } : null;
  }
  m = /^focus(?:\s+(\d{1,3})(?:\s*min)?)?(?:\s+(\S.*))?$/i.exec(t);
  if (m) {
    const minutes = m[1] ? Number(m[1]) : 50;
    return minutes >= 5 && minutes <= 240 ? { kind: 'focus', minutes, label: m[2] ?? '' } : null;
  }
  m = /^(?:to ?do|task|add)\s+(\S.*)$/i.exec(t);
  return m ? { kind: 'task', name: m[1] } : null;
}
