import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { message, useStore } from '../../core/store';
import type { Day } from '../../core/dates';
import { num, Remove, Segments, Stepper } from '../../ui/parts';
import * as data from './data';
import { columns, find, goalOn, inGrams, MEAL_NAME, MEALS, onePortion, recent, summary, total, type Dish, type Doubt, type Entry, type Food, type MealId, type Part, type Range, type Values } from './logic';
import './diet.css';

export const n = (v: number) => Math.round(v).toLocaleString('en-GB');
const COLOUR = { protein: '#b3adff', carbs: '#74c8ff', fat: '#ffbf96' };
const NAME = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };
const KEYS = ['protein', 'carbs', 'fat'] as const;
const text = (v?: number) => (v === undefined ? '' : String(v));

/** What was eaten on a day against the targets. */
export function Balance({ day, size }: { day: Day; size: number }) {
  const t = total(data.entriesOn(day)), goal = goalOn(data.goals(), day);
  const left = goal?.kcal === undefined ? null : goal.kcal - t.kcal;
  return (
    <div className="balance">
      <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={`${n(t.kcal)} kcal eaten${goal?.kcal ? ` of ${n(goal.kcal)}` : ''}`}>
        <circle cx="70" cy="70" r="60" fill="none" stroke="#1f3c43" strokeWidth="11" />
        {!!goal?.kcal && t.kcal > 0 && <circle className="fill" cx="70" cy="70" r="60" fill="none" stroke="#7fe3d1" strokeWidth="11" strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.min(100, (t.kcal / goal.kcal) * 100)} 100`} transform="rotate(-90 70 70)" />}
        <text x="70" y="75" className="balance-sum">{n(Math.abs(left ?? t.kcal))}</text>
        <text x="70" y="95">{left === null ? 'kcal' : left < 0 ? 'kcal over' : 'kcal left'}</text>
      </svg>
      <div className="grow">
        {KEYS.map((k) => (
          <div className="nutrient" key={k}>
            <div><span>{NAME[k]}</span><b>{n(t[k])} <small>{goal?.[k] ? `of ${n(goal[k])} g` : 'g'}</small></b></div>
            {!!goal?.[k] && <i><u style={{ width: `${Math.min(100, (t[k] / goal[k]) * 100)}%`, background: COLOUR[k] }} /></i>}
          </div>
        ))}
      </div>
    </div>
  );
}

const amountOf = (e: Part & Pick<Entry, 'dish' | 'portions'>) => (e.grams ? `${n(e.grams)} g` : e.dish ? `Your meal, ${e.portions} ${e.portions === 1 ? 'portion' : 'portions'}` : 'Quick add');

export function Meal({ day, meal, add, edit }: { day: Day; meal: MealId; add: () => void; edit: (e: Entry) => void }) {
  const list = data.entriesOn(day).filter((e) => e.meal === meal);
  return (
    <section className="panel meal" aria-label={MEAL_NAME[meal]}>
      <header><h2>{MEAL_NAME[meal]}</h2><span className="muted">{list.length > 0 && `${n(total(list).kcal)} kcal`}</span><button className="round" aria-label={`Add to ${MEAL_NAME[meal].toLowerCase()}`} onClick={add}>+</button></header>
      {list.map((e) => (
        <button className="food" key={e.id} onClick={() => edit(e)}><span className="grow"><b>{e.name}</b><small>{amountOf(e)}</small></span><span className="kcal">{n(e.kcal)}</span></button>
      ))}
    </section>
  );
}

const inApp = '__TAURI_INTERNALS__' in globalThis;
const Site = ({ to, children }: { to: string; children: string }) => (inApp ? <>{children} ({to})</> : <a href={`https://${to}`} target="_blank" rel="noreferrer">{children}</a>);
const Credit = () => (
  <p className="muted small credit">Contains information from <Site to="openfoodfacts.org">Open Food Facts</Site>, which is made available under the <Site to="opendatacommons.org/licenses/odbl">Open Database License</Site>. Plain foods are from the U.S. Department of Agriculture's <Site to="fdc.nal.usda.gov">FoodData Central</Site>.</p>
);

const Nutrients = ({ v }: { v: Values }) => (
  <>
    <div className="slept kcal-sum" aria-label={`${n(v.kcal)} kcal`}>{n(v.kcal)}<small>kcal</small></div>
    <div className="three">
      {KEYS.map((k) => <div key={k}><b style={{ color: COLOUR[k] }}>{v[k] === undefined ? '?' : `${n(v[k])} g`}</b><small>{NAME[k]}</small></div>)}
    </div>
  </>
);
const MealPick = ({ value, onPick }: { value: MealId; onPick: (m: MealId) => void }) => (
  <div className="field"><small>Meal</small><div className="choices">{MEALS.map((m) => <button type="button" key={m} aria-pressed={m === value} onClick={() => onPick(m)}>{MEAL_NAME[m]}</button>)}</div></div>
);
const Amount = ({ label, value, step, onChange }: { label: string; value: string; step: number; onChange: (v: string) => void }) => (
  <div className="field amount"><small>{label}</small><Stepper label={label} value={value} step={step} onChange={onChange} /></div>
);

/** Where someone is while adding or changing food. */
export type Step =
  | { at: 'pick'; tab: 'recent' | 'dishes' }
  | { at: 'food'; food: Food; entry?: Entry; fixed?: boolean }
  | { at: 'quick'; entry?: Entry }
  | { at: 'dish'; dish: Dish; entry?: Entry }
  | { at: 'make'; dish: Omit<Dish, 'id'> & { id?: string } }
  | { at: 'values'; food?: Food; code?: string; name?: string; entry?: Entry }
  | { at: 'scan' };

/** Opens something eaten before, to change it. */
export function stepFor(e: Entry): Step {
  const dish = data.dishOf(e.dish);
  if (dish) return { at: 'dish', dish, entry: e };
  if (!e.grams) return { at: 'quick', entry: e };
  const food = data.foodOf(e.food);
  const by = (v?: number) => (v === undefined ? {} : { v: (v / e.grams!) * 100 }).v;
  return { at: 'food', entry: e, food: food ?? { id: e.food!, name: e.name, from: 'own', kcal: by(e.kcal)!, protein: by(e.protein)!, carbs: by(e.carbs), fat: by(e.fat) } };
}

const SOURCE = { off: 'from Open Food Facts', usda: 'from the US food database', own: 'with your own values' };
const sourceOf = (f: Food) => { const s = SOURCE[f.from]; return f.brand ? `${f.brand}, ${s}` : s[0].toUpperCase() + s.slice(1); };
type Go = (s: Step) => void;
interface Common {
  day: Day;
  meal: MealId;
  setMeal: (m: MealId) => void;
  go: Go;
  close: () => void;
  /** Goes one step back, or closes. */
  back: () => void;
}
/** Draws the title above a step. The phone and the laptop each have their own. */
export type Frame = (title: string, note: string, back: { text: string; go: () => void }, children: ReactNode) => ReactNode;

export function Adder({ day, meal: first, start, frame, scanner, close }: { day: Day; meal: MealId; start: Step; frame: Frame; scanner?: (found: (code: string) => void) => ReactNode; close: () => void }) {
  useStore();
  const [meal, setMeal] = useState(first);
  const [steps, setSteps] = useState([start]);
  const [added, setAdded] = useState<string[]>([]);
  const step = steps.at(-1)!;
  const go = (s: Step) => setSteps([...steps, s]);
  const back = () => (steps.length > 1 ? setSteps(steps.slice(0, -1)) : close());
  const c: Common = { day, meal, setMeal, go, close, back };
  const to = MEAL_NAME[meal].toLowerCase();
  const entry = 'entry' in step ? step.entry : undefined;
  const key = `${steps.length}`;
  const cancel = { text: steps.length > 1 ? 'Back' : 'Cancel', go: back };
  switch (step.at) {
    case 'pick': return frame(`Add to ${to}`, '', { text: added.length ? 'Done' : 'Cancel', go: close }, <Pick key="pick" c={c} tab={step.tab} setTab={(tab) => setSteps([...steps.slice(0, -1), { at: 'pick', tab }])} canScan={!!scanner} added={added} didAdd={(id) => setAdded([...added, id])} />);
    case 'food': return frame(step.food.name, sourceOf(step.food), cancel, <FoodForm key={key} c={c} food={step.food} entry={entry} fixed={step.fixed} />);
    case 'quick': return frame(entry ? 'Change it' : 'Quick add', '', cancel, <QuickForm key={key} c={c} entry={entry} />);
    case 'dish': return frame(step.dish.name, 'Your meal', cancel, <DishForm key={key} c={c} dish={step.dish} entry={entry} />);
    case 'make': return frame(step.dish.id ? 'Change your meal' : 'Save as your meal', '', cancel, <MakeDish key={key} c={c} dish={step.dish} />);
    case 'values': return frame(step.food ? 'Correct the values' : 'Add a food yourself', step.code ? `Barcode ${step.code}` : '', cancel, <ValuesForm key={key} step={step} next={(food) => setSteps([...steps.filter((s) => s.at !== 'food' && s.at !== 'values' && s.at !== 'scan'), { at: 'food', food, entry, fixed: true }])} />);
    case 'scan': return frame('Scan a barcode', '', cancel, <Scan key={key} c={c} scanner={scanner!} found={(s) => setSteps([...steps.slice(0, -1), s])} />);
  }
}

const Barcode = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 8V4H7M17 4H21V8M21 16V20H17M7 20H3V16M8 8V16M12 8V16M16 8V16" /></svg>;

/** One line to choose from. The + adds it straight away. */
const Choice = ({ name, note, done, open, add }: { name: string; note: string; done?: boolean; open: () => void; add?: () => void }) => (
  <div className="food">
    <button className="grow" onClick={open}><b>{name}</b><small>{note}</small></button>
    <button className={`round ${done ? 'done' : ''}`} aria-label={`${done ? 'Added, add again' : 'Add'}: ${name}`} onClick={add ?? open}>{done ? '✓' : '+'}</button>
  </div>
);

function Pick({ c, tab, setTab, canScan, added, didAdd }: { c: Common; tab: 'recent' | 'dishes'; setTab: (t: 'recent' | 'dishes') => void; canScan: boolean; added: string[]; didAdd: (id: string) => void }) {
  const [asked, setAsked] = useState('');
  const [plain, setPlain] = useState<Food[]>([]);
  const [online, setOnline] = useState<{ asked: string; list?: Food[]; problem?: string } | null>(null);
  useEffect(() => { data.loadPlain().then(setPlain, () => {}); }, []);
  const lately = recent(data.entries()), dishes = data.dishes().sort((a, b) => a.name.localeCompare(b.name));
  const searching = asked.trim().length > 1;
  const place = () => ({ day: c.day, meal: c.meal });
  const lastOf = (food: string) => lately.find((e) => e.food === food);

  const again = (e: Entry) => (
    <Choice key={e.id} name={e.name} note={`${amountOf(e)}, ${n(e.kcal)} kcal`} done={added.includes(e.name)} open={() => c.go({ ...stepFor(e), entry: undefined } as Step)} add={() => { void data.addAgain(e, place()); didAdd(e.name); }} />
  );
  const dish = (d: Dish) => (
    <Choice key={d.id} name={d.name} note={`Your meal, ${n(onePortion(d).kcal)} kcal`} done={added.includes(d.id)} open={() => c.go({ at: 'dish', dish: d })} add={() => { void data.addDish(d, 1, place()); didAdd(d.id); }} />
  );
  const food = (f: Food) => {
    const last = lastOf(f.id);
    return last ? again(last) : <Choice key={f.id} name={f.name} note={`${f.brand ? `${f.brand}, ` : ''}${n(f.kcal)} kcal in 100 g`} open={() => c.go({ at: 'food', food: f })} />;
  };
  const search = async () => {
    const q = asked.trim();
    if (q.length < 2 || (online?.asked === q && !online.problem)) return;
    setOnline({ asked: q });
    try {
      const list = await data.searchOff(q);
      // The ones that can't be right go last.
      setOnline((o) => (o?.asked === q ? { asked: q, list: [...list.filter((f) => f.unchecked !== 'odd'), ...list.filter((f) => f.unchecked === 'odd')] } : o));
    } catch (e) {
      setOnline((o) => (o?.asked === q ? { asked: q, problem: message(e) } : o));
    }
  };

  const own = searching ? find(data.foods(), asked, 6) : [];
  const ownIds = new Set(own.map((f) => f.id));
  const packed = online?.asked === asked.trim() ? online : null;
  const today = MEALS.map((m) => ({ m, list: data.entriesOn(c.day).filter((e) => e.meal === m) })).filter((x) => x.list.length > 0);
  return (
    <div className="pick">
      <form className="food-search" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input type="search" enterKeyHint="search" aria-label="Search for food" placeholder="Search for food" autoComplete="off" value={asked} onChange={(e) => setAsked(e.target.value)} />
      </form>
      {!searching && (
        <>
          <div className="two">
            {canScan && <button className="primary" onClick={() => c.go({ at: 'scan' })}><Barcode />Scan barcode</button>}
            <button className="quiet" onClick={() => c.go({ at: 'quick' })}>Quick add</button>
          </div>
          <div><Segments label="Show" options={[{ id: 'recent', name: 'Recent' }, { id: 'dishes', name: 'My meals' }]} value={tab} onPick={setTab} /></div>
          <div className="foods">
            {tab === 'recent' ? lately.map(again) : dishes.map(dish)}
            {tab === 'recent' && !lately.length && <p className="muted">What you eat shows up here, so you can add it again with one tap.</p>}
            {tab === 'dishes' && !dishes.length && !today.length && <p className="muted">Add the parts of a meal first. Then come back here to save them as one meal.</p>}
          </div>
          {tab === 'dishes' && today.map(({ m, list }) => (
            <button key={m} className="link make" onClick={() => c.go({ at: 'make', dish: { name: '', portions: 1, parts: list.map(data.partOf) } })}>Save this {MEAL_NAME[m].toLowerCase()} as a meal</button>
          ))}
        </>
      )}
      {searching && (
        <div className="foods">
          {find(dishes, asked, 3).map(dish)}
          {own.map(food)}
          {find(plain, asked, own.length ? 6 : 10).filter((f) => !ownIds.has(f.id)).map(food)}
          <div className="online">
            {!packed && <button className="quiet" onClick={() => void search()}>Search packaged foods</button>}
            {packed && !packed.list && !packed.problem && <p className="muted" role="status">Searching Open Food Facts</p>}
            {packed?.problem && <p className="notice" role="alert"><span className="grow">{packed.problem}</span><button className="link" onClick={() => void search()}>Try again</button></p>}
            {packed?.list && <h3>{packed.list.length ? 'Packaged foods' : 'No packaged foods found'}</h3>}
          </div>
          {packed?.list?.filter((f) => !ownIds.has(f.id)).map(food)}
          <button className="link make" onClick={() => c.go({ at: 'values', name: asked.trim() })}>Not there? Add it yourself</button>
          <Credit />
        </div>
      )}
    </div>
  );
}

/** Asks about the values of a product nobody here has used before. */
function Check({ food, doubt, looking, use, type }: { food: Food; doubt: Doubt | null; looking: boolean; use: (f: Food) => void; type: () => void }) {
  const wrong = doubt || food.unchecked === 'odd';
  return (
    <div className={`check ${wrong ? 'wrong' : ''}`} role="status">
      {doubt ? <p><b>This looks too {doubt.low ? 'low' : 'high'}.</b> It says {n(food.kcal)} kcal in 100 g. Similar products have about {n(doubt.usual.kcal)}.</p>
        : wrong ? <p><b>These numbers don't add up.</b> It says {n(food.kcal)} kcal in 100 g, which doesn't fit its protein, carbs and fat.</p>
          : <p><b>{n(food.kcal)} kcal in 100 g.</b> Does that match the package?{looking && ' Comparing it with similar products.'}</p>}
      <div className="row">
        {doubt && <button type="button" className="primary" onClick={() => use({ ...food, unchecked: undefined, kcal: doubt.usual.kcal, protein: doubt.usual.protein, carbs: doubt.usual.carbs, fat: doubt.usual.fat })}>Use {n(doubt.usual.kcal)} kcal</button>}
        <button type="button" className={wrong ? 'quiet' : 'link'} onClick={type}>{wrong ? 'Type in the package' : 'No, correct it'}</button>
      </div>
    </div>
  );
}

function FoodForm({ c, food: first, entry, fixed }: { c: Common; food: Food; entry?: Entry; fixed?: boolean }) {
  const [food, setFood] = useState(first);
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [looking, setLooking] = useState(!!first.unchecked);
  const [waiting, setWaiting] = useState(false);
  const warned = useRef(0);
  useEffect(() => {
    if (!first.unchecked) return;
    let on = true;
    const done = (d: Doubt | null) => {
      if (!on) return;
      on = false;
      if (d) warned.current = Date.now();
      setDoubt(d);
      setLooking(false);
      setWaiting(false);
    };
    void data.doubtAbout(first).then(done);
    const timer = setTimeout(() => done(null), 5000);
    return () => { on = false; clearTimeout(timer); };
  }, []);
  const last = recent(data.entries(), 1000).find((e) => e.food === food.id)?.grams;
  const [grams, setGrams] = useState(text(entry?.grams ?? last ?? food.portions?.[0]?.grams ?? 100));
  const [sure, setSure] = useState(false);
  const g = num(grams), ready = g > 0 && g <= 5000;
  // Only a new amount or corrected values change what was counted.
  const values: Values = entry && !fixed && g === entry.grams ? entry : inGrams(food, g);
  const chips = [{ name: '100 g', grams: 100 }, ...(food.portions ?? []).map((p) => ({ name: `${p.name}, ${p.grams} g`, grams: p.grams })), ...(last && !entry ? [{ name: `Last time, ${last} g`, grams: last }] : [])];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    // The comparison comes first, and a warning that has only just appeared has to be seen.
    if (looking) return setWaiting(true);
    if (doubt && Date.now() - warned.current < 700) return;
    const { kcal, protein, carbs, fat } = values;
    if (entry) void data.changeEntry({ ...entry, name: food.name, grams: g, meal: c.meal, kcal, protein, carbs, fat });
    else void data.addFood(food, g, c);
    c.close();
  };
  return (
    <form onSubmit={submit} className="add-form">
      <Nutrients v={values} />
      {food.unchecked && <Check food={food} doubt={doubt} looking={looking} use={(f) => { setFood(f); setDoubt(null); }} type={() => c.go({ at: 'values', food })} />}
      <Amount label="Amount, grams" value={grams} step={10} onChange={setGrams} />
      <div className="choices">{chips.map((x) => <button type="button" key={x.name} aria-pressed={g === x.grams} onClick={() => setGrams(String(x.grams))}>{x.name}</button>)}</div>
      <MealPick value={c.meal} onPick={c.setMeal} />
      <button className={`${doubt ? 'quiet' : 'primary'} save`} disabled={!ready || waiting}>{waiting ? 'Checking the values' : entry ? 'Save' : `Add to ${MEAL_NAME[c.meal].toLowerCase()}${doubt ? ' anyway' : ''}`}</button>
      <div className="add-foot">
        {!food.unchecked && <button type="button" className="link" onClick={() => c.go({ at: 'values', food, entry })}>Something wrong? Correct the values</button>}
        {entry && <Remove sure={sure} ask={() => setSure(true)} go={() => { void data.removeEntry(entry.id); c.close(); }} text="its calories" />}
      </div>
      {food.from !== 'own' && <Credit />}
    </form>
  );
}

function QuickForm({ c, entry }: { c: Common; entry?: Entry }) {
  const [f, setF] = useState({ name: entry && entry.name !== 'Quick add' ? entry.name : '', kcal: text(entry?.kcal), protein: text(entry?.protein || undefined) });
  const [sure, setSure] = useState(false);
  const [nameless, setNameless] = useState(false);
  const v = { name: f.name.trim() || 'Quick add', kcal: Math.round(num(f.kcal)), protein: num(f.protein) };
  const ready = v.kcal > 0 && v.kcal <= 10000 && v.protein <= 1000;
  const save = (keep: boolean) => {
    if (!ready) return;
    if (keep && !f.name.trim()) return setNameless(true);
    if (keep) void data.saveDish({ name: v.name, portions: 1, parts: [{ ...v }] });
    if (entry) void data.changeEntry({ ...entry, ...v, meal: c.meal });
    else void data.addQuick(v, c);
    c.close();
  };
  return (
    <form className="add-form" onSubmit={(e) => { e.preventDefault(); save(false); }}>
      <label>What was it? You can skip this<input value={f.name} maxLength={80} autoComplete="off" onChange={(e) => { setF({ ...f, name: e.target.value }); setNameless(false); }} /></label>
      {nameless && <p className="notice" role="alert">Give it a name first, so you can find it again.</p>}
      <Amount label="Calories" value={f.kcal} step={50} onChange={(kcal) => setF({ ...f, kcal })} />
      <Amount label="Protein, grams" value={f.protein} step={5} onChange={(protein) => setF({ ...f, protein })} />
      <MealPick value={c.meal} onPick={c.setMeal} />
      <p className="muted">A rough guess is fine.</p>
      <button className="primary save" disabled={!ready}>{entry ? 'Save' : `Add to ${MEAL_NAME[c.meal].toLowerCase()}`}</button>
      <div className="add-foot">
        {entry ? <Remove sure={sure} ask={() => setSure(true)} go={() => { void data.removeEntry(entry.id); c.close(); }} text="its calories" /> : <button type="button" className="link" disabled={!ready} onClick={() => save(true)}>Save as one of my meals</button>}
      </div>
    </form>
  );
}

function DishForm({ c, dish, entry }: { c: Common; dish: Dish; entry?: Entry }) {
  const [count, setCount] = useState(text(entry?.portions ?? 1));
  const [sure, setSure] = useState(false);
  const p = num(count), ready = p > 0 && p <= 50;
  const values: Values = entry && p === entry.portions ? entry : onePortion(dish, p);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const { kcal, protein, carbs, fat } = values;
    if (entry) void data.changeEntry({ ...entry, portions: p, meal: c.meal, kcal, protein, carbs, fat });
    else void data.addDish(dish, p, c);
    c.close();
  };
  return (
    <form className="add-form" onSubmit={submit}>
      <Nutrients v={values} />
      <Amount label="Portions" value={count} step={0.5} onChange={setCount} />
      <MealPick value={c.meal} onPick={c.setMeal} />
      <button className="primary save" disabled={!ready}>{entry ? 'Save' : `Add to ${MEAL_NAME[c.meal].toLowerCase()}`}</button>
      <div className="add-foot">
        {entry ? <Remove sure={sure} ask={() => setSure(true)} go={() => { void data.removeEntry(entry.id); c.close(); }} text="its calories" /> : <button type="button" className="link" onClick={() => c.go({ at: 'make', dish })}>Change this meal</button>}
      </div>
    </form>
  );
}

function MakeDish({ c, dish }: { c: Common; dish: Omit<Dish, 'id'> & { id?: string } }) {
  const [name, setName] = useState(dish.name);
  const [count, setCount] = useState(String(dish.portions));
  const [parts, setParts] = useState(dish.parts);
  const [sure, setSure] = useState(false);
  const p = num(count), ready = !!name.trim() && p >= 0.5 && p <= 50 && parts.length > 0;
  // Everything opened before this has the old version of the meal.
  const done = () => c.close();
  return (
    <form className="add-form" onSubmit={(e) => { e.preventDefault(); if (ready) { void data.saveDish({ id: dish.id, name: name.trim(), portions: p, parts }); done(); } }}>
      <label>Name<input value={name} maxLength={80} autoComplete="off" placeholder="Chicken rice bowl" onChange={(e) => setName(e.target.value)} /></label>
      <div className="foods">
        {parts.map((x, i) => (
          <div className="food" key={i}><span className="grow"><b>{x.name}</b><small>{x.grams ? `${n(x.grams)} g, ` : ''}{n(x.kcal)} kcal</small></span>{parts.length > 1 && <button type="button" className="link" aria-label={`Leave out ${x.name}`} onClick={() => setParts(parts.filter((_, k) => k !== i))}>Leave out</button>}</div>
        ))}
      </div>
      <Amount label="How many portions is all of this?" value={count} step={1} onChange={setCount} />
      {p > 0 && <p className="muted">One portion is {n(onePortion({ parts, portions: p }).kcal)} kcal.</p>}
      <button className="primary save" disabled={!ready}>Save meal</button>
      {dish.id && <div className="add-foot"><Remove sure={sure} ask={() => setSure(true)} go={() => { void data.removeDish(dish.id!); done(); }} text="keep the days it was on" /></div>}
    </form>
  );
}

function ValuesForm({ step, next }: { step: Extract<Step, { at: 'values' }>; next: (f: Food) => void }) {
  const old = step.food;
  const [f, setF] = useState({ name: old?.name ?? step.name ?? '', kcal: text(old && Math.round(old.kcal)), protein: text(old && Math.round(old.protein * 10) / 10), carbs: text(old?.carbs), fat: text(old?.fat) });
  const kcal = Math.round(num(f.kcal)), of = (t: string) => (t.trim() ? num(t) : undefined);
  const parts = [num(f.protein), of(f.carbs) ?? 0, of(f.fat) ?? 0];
  const ready = !!f.name.trim() && !!f.kcal && !!f.protein && kcal <= 900 && parts.reduce((a, b) => a + b, 0) <= 105;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const carbs = of(f.carbs), fat = of(f.fat);
    const food: Food = {
      ...(old?.brand ? { brand: old.brand } : {}), ...(old?.portions ? { portions: old.portions } : {}), ...(step.code ?? old?.code ? { code: step.code ?? old?.code } : {}),
      id: old?.id ?? (step.code ? `off-${step.code}` : `own-${Date.now().toString(36)}`), name: f.name.trim(), from: 'own', kcal, protein: num(f.protein), ...(carbs === undefined ? {} : { carbs }), ...(fat === undefined ? {} : { fat }),
    };
    void data.saveFood(food);
    next(food);
  };
  return (
    <form className="add-form" onSubmit={submit}>
      {step.code && !old && <p className="notice">Open Food Facts doesn't have this one, or not its values. Copy them from the package once, and Life OS remembers it.</p>}
      <label>Name<input value={f.name} maxLength={80} autoComplete="off" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <p className="muted">Fill in what the package says for 100 g or 100 ml.</p>
      <div className="grid-two">
        <Amount label="Calories, kcal" value={f.kcal} step={10} onChange={(v) => setF({ ...f, kcal: v })} />
        <Amount label="Protein, grams" value={f.protein} step={1} onChange={(v) => setF({ ...f, protein: v })} />
        <Amount label="Carbs, you can skip this" value={f.carbs} step={1} onChange={(v) => setF({ ...f, carbs: v })} />
        <Amount label="Fat, you can skip this" value={f.fat} step={1} onChange={(v) => setF({ ...f, fat: v })} />
      </div>
      {!ready && !!f.kcal && !!f.protein && !!f.name.trim() && <p className="notice" role="alert">That is more than fits in 100 g. Check the numbers.</p>}
      <button className="primary save" disabled={!ready}>Next</button>
    </form>
  );
}

function Scan({ c, scanner, found }: { c: Common; scanner: (found: (code: string) => void) => ReactNode; found: (s: Step) => void }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<{ busy?: boolean; problem?: string }>({});
  const look = async (text: string) => {
    setCode(text);
    setState({ busy: true });
    try {
      const food = await data.byCode(text);
      found(food ? { at: 'food', food } : { at: 'values', code: text });
    } catch (e) {
      setState({ problem: message(e) });
    }
  };
  if (state.busy) return <p className="muted" role="status">Looking up {code}</p>;
  if (state.problem) {
    return (
      <div className="add-form">
        <p className="notice" role="alert">{state.problem}</p>
        <button className="primary save" onClick={() => void look(code)}>Try again</button>
        <button className="quiet save" onClick={() => c.go({ at: 'quick' })}>Quick add</button>
      </div>
    );
  }
  return <>{scanner((t) => void look(t))}</>;
}

export function GoalPart({ now }: { now: Day }) {
  const goal = goalOn(data.goals(), now);
  const [f, setF] = useState<Record<'kcal' | (typeof KEYS)[number], string> | null>(null);
  const edit = () => setF({ kcal: text(goal?.kcal), protein: text(goal?.protein), carbs: text(goal?.carbs), fat: text(goal?.fat) });
  if (!f) {
    const all = goal && [goal.kcal && `${n(goal.kcal)} kcal`, ...KEYS.map((k) => goal[k] && (k === 'protein' || !goal.kcal || !goal.protein) && `${n(goal[k])} g ${NAME[k].toLowerCase()}`)].filter(Boolean).join(', ');
    return <div className="goal-line-text"><span className="grow">{all ? `Targets: ${all}` : 'Set your targets to earn XP and see how much is left.'}</span><button className="link" onClick={edit}>{all ? 'Change' : 'Set targets'}</button></div>;
  }
  const value = (k: keyof typeof f) => Math.round(num(f[k])) || undefined;
  const kcal = value('kcal'), ready = (kcal === undefined || (kcal >= 1000 && kcal <= 8000)) && KEYS.every((k) => (value(k) ?? 0) <= 1000);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void data.saveGoal(JSON.parse(JSON.stringify({ kcal, protein: value('protein'), carbs: value('carbs'), fat: value('fat') })) as object, now);
    setF(null);
  };
  return (
    <form className="add-form" onSubmit={submit}>
      <div className="grid-two">
        <Amount label="Calories a day" value={f.kcal} step={50} onChange={(kcal) => setF({ ...f, kcal })} />
        <Amount label="Protein, grams" value={f.protein} step={5} onChange={(protein) => setF({ ...f, protein })} />
        <Amount label="Carbs, you can skip this" value={f.carbs} step={5} onChange={(carbs) => setF({ ...f, carbs })} />
        <Amount label="Fat, you can skip this" value={f.fat} step={5} onChange={(fat) => setF({ ...f, fat })} />
      </div>
      <p className="muted small">{ready ? 'Leave a field empty for no target. This counts from today on. Earlier days keep the targets they had.' : 'Calories can be between 1,000 and 8,000.'}</p>
      <div className="form-foot"><button className="primary" disabled={!ready}>Save</button><button type="button" className="quiet" onClick={() => setF(null)}>Cancel</button></div>
    </form>
  );
}

/** Calories a day, with a band of 10% around the target. */
export function Chart({ now, range, picked, pick, width: W, height: H }: { now: Day; range: Range; picked?: Day; pick: (day: Day) => void; width: number; height: number }) {
  const [over, setOver] = useState<number | null>(null);
  const entries = data.entries(), goals = data.goals();
  const bars = columns(entries, goals, now, range), goal = goalOn(goals, now)?.kcal, s = summary(entries, goals, now, range);
  const most = Math.max(goal ? goal * 1.25 : 1000, ...bars.map((b) => b.value ?? 0)) * 1.04;
  const L = 44, B = H - 30, y = (v: number) => B - (v / most) * (B - 6);
  const slot = (W - L) / bars.length, width = Math.min(30, slot * 0.7);
  return (
    <>
      <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={bars.filter((b) => b.value !== null).map((b) => b.text).join('. ') || 'Nothing added yet'}>
        <line className="gridline" x1={L} x2={W} y1={B} y2={B} /><text x="0" y={B + 4}>0</text>
        {goal ? (
          <><rect className="target-band" x={L} width={W - L} y={y(goal * 1.1)} height={y(goal * 0.9) - y(goal * 1.1)} /><line className="goal-line" x1={L} x2={W} y1={y(goal)} y2={y(goal)} /><text className="goal-text" x="0" y={y(goal) + 4}>{n(goal)}</text></>
        ) : <><line className="gridline" x1={L} x2={W} y1={y(Math.floor(most / 1000) * 1000)} y2={y(Math.floor(most / 1000) * 1000)} /><text x="0" y={y(Math.floor(most / 1000) * 1000) + 4}>{n(Math.floor(most / 1000) * 1000)}</text></>}
        {bars.map((b, i) => {
          const x = L + i * slot;
          return (
            <g key={b.key} className={b.day ? 'day-slot' : undefined} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)} onClick={() => b.day && pick(b.day)}>
              <rect x={x} y="0" width={slot} height={H} fill="transparent" />
              {!!b.value && <rect className={`step-bar ${b.bright ? 'bright' : ''} ${over === i || (b.day === picked && !!picked) ? 'now' : ''}`} x={x + (slot - width) / 2} y={y(b.value)} width={width} height={B - y(b.value)} rx={Math.min(5, width / 3)} />}
              {b.label && (range !== 'year' || slot > 36 || (bars.length - 1 - i) % 2 === 0) && <text x={i === bars.length - 1 ? Math.min(x + slot / 2, W - 19) : x + slot / 2} y={H - 6} textAnchor="middle">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      <div className="chart-foot"><span className={over === null ? 'muted' : ''}>{over !== null && bars[over] ? bars[over].text : s ? `Average ${n(s.kcal)} kcal and ${n(s.protein)} g protein.${s.of ? ` ${s.close} of ${s.of} ${s.of === 1 ? 'day was' : 'days were'} close to your target.` : ''}` : 'Averages show up here from tomorrow on.'}</span></div>
    </>
  );
}

export const DayPick = ({ now, day, pick }: { now: Day; day: Day; pick: (day: Day) => void }) => {
  const [open, setOpen] = useState(false);
  if (day !== now) return <button className="link day-pick" onClick={() => { setOpen(false); pick(now); }}>Back to today</button>;
  return open
    ? <input type="date" aria-label="Another day" max={now} defaultValue={day} onChange={(e) => e.target.value && e.target.value <= now && pick(e.target.value)} />
    : <button className="link day-pick" onClick={() => setOpen(true)}>Another day</button>;
};
