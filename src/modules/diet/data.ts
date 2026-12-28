import type { Write } from '../../core/backend';
import { shortDay, today, type Day } from '../../core/dates';
import type { Describe } from '../../core/modules';
import { newId, store } from '../../core/store';
import { compare, fromOff, inGrams, MEAL_NAME, onePortion, plain, type Dish, type Doubt, type Entry, type Food, type Goal, type MealId, type Part } from './logic';

const MODULE = 'diet';
export const SCHEMA = 1;

const record = (kind: string, { id, ...data }: { id: string }): Write => ({ module: MODULE, kind, id, data, schema: SCHEMA });
const gone = (kind: string, id: string): Write => ({ module: MODULE, kind, id, data: null, schema: SCHEMA });

export const entries = () => store.list<Entry>(MODULE, 'entry', SCHEMA);
export const foods = () => store.list<Food>(MODULE, 'food', SCHEMA);
export const dishes = () => store.list<Dish>(MODULE, 'dish', SCHEMA);
export const goals = () => store.list<Goal>(MODULE, 'goal', SCHEMA);
export const entriesOn = (day: Day) => entries().filter((e) => e.day === day).sort((a, b) => a.at - b.at);
export const foodOf = (id?: string) => foods().find((f) => f.id === id);
export const dishOf = (id?: string) => dishes().find((d) => d.id === id);

export interface Place {
  day: Day;
  meal: MealId;
}
const stamp = ({ day, meal }: Place) => ({ id: newId(), at: Date.now(), day, meal });

export const saveFood = ({ everyday: _, unchecked: __, ...f }: Food) => store.save([record('food', f)]);
/** Adds a food, and remembers it for next time. */
export function addFood({ everyday: _, unchecked: __, ...f }: Food, grams: number, place: Place) {
  const known = foodOf(f.id);
  return store.save([
    ...(known && JSON.stringify(known) === JSON.stringify(f) ? [] : [record('food', f)]),
    record('entry', { ...stamp(place), name: f.name, food: f.id, grams, ...inGrams(f, grams) } as Entry),
  ]);
}
export const addQuick = (v: Omit<Part, 'food' | 'grams'>, place: Place) => store.save([record('entry', { ...stamp(place), ...v } as Entry)]);
export const addDish = (d: Dish, portions: number, place: Place) =>
  store.save([record('entry', { ...stamp(place), name: d.name, dish: d.id, portions, ...onePortion(d, portions) } as Entry)]);
/** The same thing and amount again. A food or meal corrected since then counts with its new values. */
export function addAgain(e: Entry, place: Place) {
  const { id: _, ...old } = e;
  const food = e.grams ? foodOf(e.food) : undefined, dish = dishOf(e.dish);
  const now = food ? { name: food.name, ...inGrams(food, e.grams!) } : dish ? { name: dish.name, ...onePortion(dish, e.portions) } : {};
  return store.save([record('entry', { ...old, ...now, ...stamp(place) } as Entry)]);
}
export const changeEntry = (e: Entry) => store.save([record('entry', e)]);
export const removeEntry = (id: string) => store.save([gone('entry', id)]);

export const partOf = ({ name, food, grams, kcal, protein, carbs, fat }: Entry): Part =>
  JSON.parse(JSON.stringify({ name, food, grams, kcal, protein, carbs, fat })) as Part;
export const saveDish = (d: Omit<Dish, 'id'> & { id?: string }) => store.save([record('dish', { ...d, id: d.id ?? newId() } as Dish)]);
export const removeDish = (id: string) => store.save([gone('dish', id)]);

export const saveGoal = (g: Omit<Goal, 'day'>, day: Day = today()) => store.save([record('goal', { id: day, day, ...g } as Goal & { id: string })]);

export const describe: Describe = (kind, _, data) => {
  const v = data as Entry & Goal;
  const facts = [v.kcal !== undefined && `${v.kcal} kcal`, v.protein !== undefined && `${v.protein} g protein`].filter((f): f is string => !!f);
  if (kind === 'goal') return { what: `Diet targets from ${shortDay(v.day)}`, facts };
  if (kind === 'dish') return { what: `Your meal ${v.name}`, facts: [`${(data as Dish).parts.length} parts`, `${(data as Dish).portions} portions`] };
  if (kind === 'food') return { what: `Food ${v.name}`, facts: facts.map((f) => `${f} in 100 g`) };
  return { what: `${v.name}, ${MEAL_NAME[v.meal].toLowerCase()} on ${shortDay(v.day)}`, facts: [...(v.grams ? [`${v.grams} g`] : []), ...facts] };
};

type Row = [number, string, number, number, number, number, [string, number][], 1?];
let plainFoods: Promise<Food[]> | undefined;
/** The built-in list of plain foods, from the US Department of Agriculture. */
export const loadPlain = () => (plainFoods ??= import('./plain-foods.json').then(
  (m) => (m.default as unknown as Row[]).map(([id, name, kcal, protein, carbs, fat, portions, everyday]) => ({ id: `usda-${id}${everyday ? `-${plain(name).replace(/[^a-z0-9]+/g, '-')}` : ''}`, name, kcal, protein, carbs, fat, from: 'usda' as const, ...(everyday ? { everyday: true } : {}), ...(portions.length ? { portions: portions.map(([name, grams]) => ({ name, grams })) } : {}) })),
  (e) => { plainFoods = undefined; throw e; },
));

const FIELDS = 'code,product_name,brands,nutriments,serving_quantity';
async function ask(url: string): Promise<Record<string, unknown> | null> {
  let r: Response;
  try {
    // Only the search itself goes along: no cookies, and not which page asked.
    r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new Error('Open Food Facts could not be reached. Check your internet, or use Quick add.');
  }
  if (r.status === 404) return null;
  if (r.status === 429 || r.status === 503) throw new Error('Open Food Facts is busy. Try again in a minute.');
  if (!r.ok) throw new Error('Open Food Facts did not answer as expected. Try again later.');
  return (await r.json().catch(() => null)) as Record<string, unknown> | null;
}
/** Looks up a barcode, first among the foods you used before. */
export async function byCode(code: string): Promise<Food | null> {
  const same = (a?: string) => a?.replace(/^0+/, '') === code.replace(/^0+/, '');
  const known = foods().find((f) => same(f.code));
  if (known) return known;
  const r = await ask(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`);
  return r?.product ? fromOff({ code, ...(r.product as object) }) : null;
}
/** Open Food Facts allows ten searches a minute, so this only runs when asked for. */
export async function searchOff(text: string): Promise<Food[]> {
  const r = await ask(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(text)}&page_size=24&fields=${FIELDS}`);
  return ((r?.hits ?? []) as Record<string, unknown>[]).flatMap((p) => fromOff(p) ?? []);
}

const compared = new Map<string, Promise<Doubt | null>>();
/** Compares a new product with others of the same name. Without an answer there is simply nothing to say. */
export function doubtAbout(food: Food): Promise<Doubt | null> {
  if (!compared.has(food.id)) {
    const words = [...new Set(`${food.name} ${food.brand ?? ''}`.toLowerCase().split(/\s+/))].join(' ');
    compared.set(food.id, searchOff(words).then((others) => compare(food, others), () => { compared.delete(food.id); return null; }));
  }
  return compared.get(food.id)!;
}
