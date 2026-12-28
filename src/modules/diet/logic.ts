import { addDays, monthName, shortDay, toDate, type Day } from '../../core/dates';

/** Carbs and fat can be unknown, for example after a quick add. */
export interface Values {
  kcal: number;
  protein: number;
  carbs?: number;
  fat?: number;
}
export interface Portion {
  name: string;
  grams: number;
}
/** Something you ate before, with its values for 100 g. Kept so it can be used again without internet. */
export interface Food extends Values {
  id: string;
  name: string;
  brand?: string;
  /** The number under the barcode. */
  code?: string;
  portions?: Portion[];
  from: 'off' | 'usda' | 'own';
  /** One of the built-in everyday names, which searching puts first. Not saved. */
  everyday?: boolean;
  /** Set while a product is new, until it is added. Not saved. `odd` means its own numbers don't fit together. */
  unchecked?: 'fine' | 'odd';
}
export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export type MealId = (typeof MEALS)[number];
export const MEAL_NAME: Record<MealId, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };

/** One thing eaten. It keeps its own values, so correcting a food leaves earlier days alone. */
export interface Entry extends Values {
  id: string;
  day: Day;
  meal: MealId;
  at: number;
  name: string;
  /** Set for a food with an amount in grams. */
  food?: string;
  grams?: number;
  /** Set for one of your own meals. */
  dish?: string;
  portions?: number;
}
export type Part = Pick<Entry, 'name' | 'food' | 'grams'> & Values;
/** One of your own meals. `portions` is how many people the parts together feed. */
export interface Dish {
  id: string;
  name: string;
  parts: Part[];
  portions: number;
}
/** The targets from a day on. Earlier days keep theirs. Anything left empty has no target. */
export interface Goal {
  day: Day;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export const XP = { kcal: 10, protein: 5 };
/** How far from the calorie target still counts, either way, so that eating too little earns nothing. */
export const CLOSE = 0.1;

const tidy = (v: number) => Math.round(v * 10) / 10;
const times = (v: Values, by: number): Values => ({
  kcal: Math.round(v.kcal * by),
  protein: tidy(v.protein * by),
  ...(v.carbs === undefined ? {} : { carbs: tidy(v.carbs * by) }),
  ...(v.fat === undefined ? {} : { fat: tidy(v.fat * by) }),
});
export const inGrams = (f: Values, grams: number) => times(f, grams / 100);

export function total(list: Values[]): Required<Values> {
  const add = (of: (v: Values) => number | undefined) => tidy(list.reduce((t, v) => t + (of(v) ?? 0), 0));
  return { kcal: Math.round(add((v) => v.kcal)), protein: add((v) => v.protein), carbs: add((v) => v.carbs), fat: add((v) => v.fat) };
}
/** One portion of a dish. Carbs or fat stay unknown if they are for any part. */
export function onePortion(d: Pick<Dish, 'parts' | 'portions'>, count = 1): Values {
  const { carbs, fat, ...rest } = total(d.parts);
  const known = (of: keyof Values) => d.parts.every((p) => p[of] !== undefined);
  return times({ ...rest, ...(known('carbs') ? { carbs } : {}), ...(known('fat') ? { fat } : {}) }, count / d.portions);
}

export const goalOn = (goals: Goal[], day: Day): Goal | undefined =>
  goals.filter((g) => g.day <= day).sort((a, b) => a.day.localeCompare(b.day)).at(-1);
export const close = (kcal: number, goal?: number) => !!goal && Math.abs(kcal - goal) <= goal * CLOSE;

const byDay = (entries: Entry[]) => {
  const days = new Map<Day, Entry[]>();
  for (const e of entries) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  return days;
};

export function xp(entries: Entry[], goals: Goal[], now: Day): number {
  let sum = 0;
  for (const [day, list] of byDay(entries)) {
    if (day > now) continue;
    const g = goalOn(goals, day), t = total(list);
    // Calories only count once the day is over, or dinner could take the points away again.
    if (day < now && close(t.kcal, g?.kcal)) sum += XP.kcal;
    if (g?.protein && t.protein >= g.protein) sum += XP.protein;
  }
  return sum;
}

/** The meal someone most likely means at this time of day. */
export const mealAt = (hour: number): MealId => (hour >= 4 && hour < 11 ? 'breakfast' : hour >= 11 && hour < 15 ? 'lunch' : hour >= 17 && hour < 22 ? 'dinner' : 'snacks');

/** What was eaten lately, newest first, each thing once. */
export function recent(entries: Entry[], most = 30): Entry[] {
  const seen = new Set<string>();
  return [...entries].sort((a, b) => b.at - a.at).filter((e) => {
    const key = e.food ?? e.dish ?? (e.name === 'Quick add' ? `quick ${e.kcal}` : `named ${e.name.toLowerCase()}`);
    return !seen.has(key) && !!seen.add(key);
  }).slice(0, most);
}

export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** The built-in list puts these in front of the name people look for. */
const KINDS = new Set(['fish', 'nuts', 'spices', 'cereals', 'seeds', 'beverages', 'crustaceans', 'mollusks', 'alcoholic', 'beverage']);
/** Finds foods where every word starts a word of the name. Names that start with it, and short ones, come first. */
export function find<T extends { name: string; brand?: string; everyday?: boolean }>(list: T[], text: string, most: number): T[] {
  const asked = plain(text).split(/[^a-z0-9]+/).filter(Boolean);
  if (!asked.length) return [];
  // The list says "Bananas" and "Egg", whichever way it is typed.
  const same = (word: string, a: string) => word.startsWith(a) || (a.length > 3 && a.endsWith('s') && word === a.slice(0, -1));
  const hits: { item: T; score: number }[] = [];
  for (const item of list) {
    const words = plain(`${item.name} ${item.brand ?? ''}`).split(/[^a-z0-9]+/);
    if (KINDS.has(words[0]) && words[0] !== asked[0]) words.shift();
    let score = item.name.length / 20;
    for (const [i, a] of asked.entries()) {
      const at = words.findIndex((w) => same(w, a));
      if (at < 0) { score = -1; break; }
      const whole = words[at] === a || words[at] === `${a}s` || `${words[at]}s` === a;
      score += (at === i ? 0 : 2 + at) + (whole ? 0 : 3);
    }
    if (score >= 0) hits.push({ item, score: score - (item.everyday ? 12 : words.includes('raw') ? 3 : words.includes('cooked') ? 2 : 0) });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, most).map((h) => h.item);
}

const number = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined; };
/** Reads one product from Open Food Facts. People type these in, so anything can be missing or impossible. */
export function fromOff(p: Record<string, unknown>): Food | null {
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kj = number(n['energy-kj_100g']) ?? number(n['energy_100g']);
  const kcal = number(n['energy-kcal_100g']) ?? (kj === undefined ? undefined : kj / 4.184);
  const name = String(p.product_name || '').trim().slice(0, 80);
  const code = String(p.code ?? '');
  const protein = number(n.proteins_100g), carbs = number(n.carbohydrates_100g), fat = number(n.fat_100g);
  if (!name || !/^\d{6,14}$/.test(code) || kcal === undefined || protein === undefined) return null;
  if (kcal > 950 || [protein, carbs, fat].some((v) => v !== undefined && v > 100.5)) return null;
  const brands = Array.isArray(p.brands) ? p.brands[0] : String(p.brands ?? '').split(',')[0];
  const brand = String(brands ?? '').replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim().slice(0, 40);
  const serving = number(p.serving_quantity);
  return {
    id: `off-${code}`, name, code, from: 'off', unchecked: addsUp(p) ? 'fine' : 'odd', kcal: Math.round(kcal), protein: tidy(protein),
    ...(brand ? { brand } : {}),
    ...(carbs === undefined ? {} : { carbs: tidy(carbs) }), ...(fat === undefined ? {} : { fat: tidy(fat) }),
    ...(serving && serving < 2000 ? { portions: [{ name: 'serving', grams: tidy(serving) }] } : {}),
  };
}

/** Whether calories, protein, carbs and fat fit together, with room for rounding and how countries count fibre. */
export function addsUp(p: Record<string, unknown>): boolean {
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const energy = number(n['energy-kcal_100g']);
  const [protein, carbs, fat] = ['proteins_100g', 'carbohydrates_100g', 'fat_100g'].map((k) => number(n[k]));
  if (energy === undefined || protein === undefined || carbs === undefined || fat === undefined) return true;
  if (protein + carbs + fat > 105) return false;
  // Wine, vinegar and the like get their energy from things that are rarely filled in.
  if (energy <= 90 && protein + carbs + fat < 8) return true;
  // Fibre gives 2, alcohol 7, and sweeteners up to 2.4 kcal a gram. American labels count fibre and sweeteners as carbs without saying so.
  const fibre = number(n.fiber_100g) ?? 0, sweet = number(n.polyols_100g) ?? ((number(n.sugars_100g) ?? 0) < 2 ? carbs * 0.6 : 0);
  const least = protein * 4 + Math.max(0, carbs - sweet - fibre) * 4 + fat * 9;
  const most = protein * 4 + carbs * 4 + fat * 9 + fibre * 2 + (number(n.alcohol_100g) ?? 0) * 5.6;
  return energy >= least * 0.75 - 20 && energy <= most * 1.25 + 25;
}

const wordsOf = (text: string) => [...new Set(plain(text).split(/[^a-z0-9]+/).filter((w) => w.length > 1))];
const among = (some: string[], all: string[]) => some.filter((a) => all.some((b) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a))))).length / (some.length || 1);
export interface Doubt {
  /** The product most like the others, to take the values from. */
  usual: Food;
  low: boolean;
}
/** Compares a product with others of about the same name. Only speaks up when those agree with each other. */
export function compare(food: Food, others: Food[]): Doubt | null {
  const mine = wordsOf(food.name), brand = wordsOf(food.brand ?? '');
  const alike = others.filter((o) => {
    if (o.code === food.code || o.unchecked === 'odd') return false;
    const theirs = wordsOf(o.name), extra = [...brand, ...wordsOf(o.brand ?? '')];
    // The brand is in some names and not in others.
    return among(mine, [...theirs, ...extra]) >= 0.8 && among(theirs, [...mine, ...extra]) >= 0.7;
  }).sort((a, b) => a.kcal - b.kcal);
  if (alike.length < 3) return null;
  const middle = alike[Math.floor(alike.length / 2)].kcal;
  if (middle < 20) return null;
  if (alike.filter((o) => Math.abs(o.kcal - middle) <= 10 + middle * 0.12).length / alike.length < 0.7) return null;
  if (Math.abs(food.kcal - middle) <= 20 + middle * 0.25) return null;
  const known = alike.filter((o) => o.carbs !== undefined && o.fat !== undefined);
  const usual = (known.length ? known : alike).reduce((a, b) => (Math.abs(b.kcal - middle) < Math.abs(a.kcal - middle) ? b : a));
  return { usual, low: food.kcal < middle };
}

/** Whether the last digit of a barcode fits the others, which catches a misread one. */
export function isCode(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number), check = digits.pop()!;
  return (10 - (digits.reverse().reduce((t, d, i) => t + d * (i % 2 ? 1 : 3), 0) % 10)) % 10 === check;
}

export type Range = 'week' | 'month' | 'year';
export const DAYS = { week: 7, month: 30, year: 365 };
const n = (v: number) => v.toLocaleString('en-GB');
export interface Column {
  key: string;
  label: string;
  text: string;
  value: number | null;
  bright: boolean;
  day?: Day;
}
export function columns(entries: Entry[], goals: Goal[], now: Day, range: Range): Column[] {
  const by = byDay(entries);
  if (range === 'year') {
    const [y, m] = now.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const month = new Date(y, m - 12 + i, 1, 12);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      const days = [...by].filter(([d]) => d.startsWith(key) && d < now).sort(([a], [b]) => a.localeCompare(b));
      const value = days.length ? Math.round(days.reduce((t, [, l]) => t + total(l).kcal, 0) / days.length) : null;
      const name = month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      return { key, label: monthName(`${key}-01`), value, bright: value !== null && close(value, goalOn(goals, days.at(-1)![0])?.kcal), text: `${name}: ${value === null ? 'nothing yet' : `${n(value)} kcal a day`}` };
    });
  }
  return Array.from({ length: DAYS[range] }, (_, i) => {
    const day = addDays(now, i - DAYS[range] + 1), list = by.get(day);
    const label = day === now ? 'Today' : range === 'week' ? toDate(day).toLocaleDateString('en-GB', { weekday: 'short' }) : (DAYS[range] - 1 - i) % 7 === 0 ? shortDay(day) : '';
    if (!list) return { key: day, day, label, value: null, bright: false, text: `${shortDay(day)}: nothing added` };
    const t = total(list);
    return { key: day, day, label, value: t.kcal, bright: close(t.kcal, goalOn(goals, day)?.kcal), text: `${shortDay(day)}: ${n(t.kcal)} kcal, ${Math.round(t.protein)} g protein` };
  });
}

/** Averages over the days with something added. Today isn't over, so it is left out. */
export function summary(entries: Entry[], goals: Goal[], now: Day, range: Range) {
  const days = [...byDay(entries)].filter(([d]) => d < now && d > addDays(now, -DAYS[range])).map(([d, l]) => ({ ...total(l), goal: goalOn(goals, d) }));
  if (!days.length) return null;
  const aimed = days.filter((d) => d.goal?.kcal);
  return { of: aimed.length, close: aimed.filter((d) => close(d.kcal, d.goal!.kcal)).length, kcal: Math.round(days.reduce((t, d) => t + d.kcal, 0) / days.length), protein: Math.round(days.reduce((t, d) => t + d.protein, 0) / days.length) };
}
