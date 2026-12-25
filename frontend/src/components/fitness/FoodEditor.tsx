import { useMemo, useState } from "react";
import { FOODS, type KnownFood } from "../../foods";
import { findFoods, MEALS, newId, number, ownFoods, perOne, portion, quantityName, readFood, same } from "../../fitness";
import type { Food, Macros, Meal } from "../../types";
import { CheckIcon, CloseIcon, EditIcon, ForwardIcon, MinusIcon, PlusIcon, TrashIcon } from "../Icons";
import { NumberField } from "./NumberField";

const IDEAS = 7;

export function MealSwitch({ meal, onChange }: { meal: Meal; onChange: (meal: Meal) => void }) {
  return (
    <div className="segments meal-switch" role="radiogroup" aria-label="Meal">
      {(Object.keys(MEALS) as Meal[]).map((m) => <button key={m} type="button" role="radio" aria-checked={m === meal} onClick={() => onChange(m)}>{MEALS[m]}</button>)}
    </div>
  );
}

/** Type what you ate in one line. What Hisaab doesn't know, it asks the calories of. */
export function FoodLine({ own, line, onLine, onAdd, autoFocus }: {
  own: KnownFood[];
  line: string;
  onLine: (line: string) => void;
  onAdd: (items: Omit<Food, "id" | "day" | "meal">[]) => void;
  autoFocus?: boolean;
}) {
  const [given, setGiven] = useState<Record<string, number | null>>({});
  const read = readFood(line, own).map((f) => ({ ...f, asked: f.kcal === null, kcal: f.kcal ?? given[f.name] ?? null }));
  const ready = read.length > 0 && read.every((f) => f.kcal !== null);
  const total = read.reduce((n, f) => n + (f.kcal ?? 0), 0);
  const add = () => {
    if (!ready) return;
    onAdd(read.map(({ asked: _asked, ...f }) => ({ ...f, kcal: Math.round(f.kcal!) })));
    setGiven({});
    onLine("");
  };
  return (
    <form className="food-line" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="quick-add">
        <PlusIcon />
        <input value={line} maxLength={250} data-focus autoFocus={autoFocus} enterKeyHint="done" placeholder="2 roti, 1 katori dal, 200g curd" aria-label="What did you eat?" onChange={(e) => onLine(e.target.value)} />
        {read.length > 0 && <button type="submit" className="pill" disabled={!ready}>{ready ? `Add ${number(total, 0)} kcal` : "Add"}</button>}
      </div>
      {read.length > 0 && (
        <ul className="food-read" aria-live="polite">
          {read.map((f, i) => (
            <li key={i}>
              <span><strong>{f.name}</strong> <small>{quantityName(f)}</small></span>
              {f.asked ? <label>How many? <NumberField whole max={20_000} value={given[f.name] ?? null} label={`Calories in ${f.name}`} placeholder="–" onChange={(kcal) => setGiven((now) => ({ ...now, [f.name]: kcal }))} /> kcal</label>
                : <b>{number(f.kcal!, 0)} kcal</b>}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

const MACROS = [["protein", "Protein"], ["carbs", "Carbs"], ["fat", "Fat"]] as const;
const NOTHING: Macros = { kcal: 0, protein: null, carbs: null, fat: null };
type Draft = Omit<Food, "id" | "day" | "kcal"> & { kcal: number | null };

function Details({ start, own, isNew, onSave, onRemove }: {
  start: Draft;
  own: KnownFood[];
  isNew: boolean;
  onSave: (food: Omit<Food, "id" | "day">) => void;
  onRemove?: () => void;
}) {
  const [form, setForm] = useState(start);
  // Kept exactly, so that nothing is lost to rounding when the amount goes up and down.
  const [per, setPer] = useState<Macros>(() => perOne({ ...start, kcal: start.kcal ?? 0 }, start.quantity || 1));
  const { quantity, unit } = form;
  const known = [...own, ...FOODS].find((f) => same(f.name, form.name) && f.grams && f.unit !== "g") ?? null;
  const resize = (next: number | null) => setForm({ ...form, quantity: next ?? 0, ...(next && form.kcal !== null ? portion(per, next) : {}) });
  const change = (fields: Partial<Macros> | { kcal: null }) => {
    const next = { ...form, ...fields };
    setForm(next);
    if (quantity) setPer(perOne({ ...next, kcal: next.kcal ?? 0 }, quantity));
  };
  /** Between grams and pieces. It stays as much as it was. */
  const measure = (next: string) => {
    if (next === unit || !known?.grams) return;
    const by = next === "g" ? known.grams : 1 / known.grams;
    const size = Math.max(Math.round(quantity * by * 100) / 100, 0.01);
    setForm({ ...form, unit: next, quantity: size });
    setPer(perOne({ ...form, kcal: form.kcal ?? 0 }, size));
  };
  const step = unit === "g" ? 25 : 0.5;
  const ready = !!form.name.trim() && quantity > 0 && form.kcal !== null;
  return (
    <form className="food-details" onSubmit={(e) => { e.preventDefault(); if (ready) onSave({ ...form, name: form.name.trim(), unit: unit.trim(), kcal: Math.round(form.kcal!) }); }}>
      <input className="note-input" value={form.name} maxLength={80} placeholder="What was it?" aria-label="Name" data-focus={start.name ? undefined : true} autoFocus={!start.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <div className="stepper">
        <button type="button" aria-label="Less" disabled={quantity <= step} onClick={() => resize(Math.max(step, quantity - step))}><MinusIcon /></button>
        <NumberField value={quantity || null} max={10_000} label="How much" onChange={resize} />
        <button type="button" aria-label="More" onClick={() => resize(quantity + step)}><PlusIcon /></button>
      </div>
      {known && (unit === known.unit || unit === "g") ? (
        <div className="segments unit-switch" role="radiogroup" aria-label="Unit">
          {[known.unit, "g"].map((u) => <button key={u} type="button" role="radio" aria-checked={u === unit} onClick={() => measure(u)}>{u === "g" ? "grams" : u}</button>)}
        </div>
      ) : <input className="unit-input" value={unit} maxLength={20} placeholder="Of what? piece, katori, g…" aria-label="Unit" onChange={(e) => setForm({ ...form, unit: e.target.value })} />}
      <label className="food-kcal"><NumberField whole max={20_000} value={form.kcal} label="Calories" placeholder="0" onChange={(kcal) => change({ kcal })} /><span>kcal</span></label>
      <div className="macro-fields">
        {MACROS.map(([key, label]) => <label key={key}><span>{label}</span><span><NumberField max={2000} value={form[key]} label={`${label} in grams`} placeholder="–" onChange={(value) => change({ [key]: value })} />g</span></label>)}
      </div>
      <MealSwitch meal={form.meal} onChange={(meal) => setForm({ ...form, meal })} />
      <div className="editor-actions">
        {onRemove && <button type="button" className="delete" aria-label="Delete" title="Delete" onClick={onRemove}><TrashIcon /></button>}
        <button type="submit" className="primary-button" disabled={!ready}>{isNew ? <PlusIcon /> : <CheckIcon />}{isNew ? `Add to ${MEALS[form.meal].toLowerCase()}` : "Save"}</button>
      </div>
    </form>
  );
}

/** Adds something you ate, by typing it or from what you often eat, or changes it. */
export function FoodEditor({ food, day, meal: first, eaten, onSave, onRemove, onClose }: {
  /** Null while adding. */
  food: Food | null;
  day: string;
  meal: Meal;
  eaten: Food[];
  onSave: (items: Food[]) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState(first);
  const [line, setLine] = useState("");
  const [draft, setDraft] = useState<Draft | null>(food);
  const own = useMemo(() => ownFoods(eaten), [eaten]);
  const typed = readFood(line, own).at(-1);
  // What you eat at this meal comes first.
  const usual = useMemo(() => ownFoods([...eaten.filter((f) => f.meal === meal), ...eaten]), [eaten, meal]);
  const ideas = typed ? findFoods(typed.name, own, IDEAS) : usual.length ? usual.slice(0, IDEAS) : FOODS.filter((f) => ["Roti", "Rice", "Dal", "Egg", "Curd", "Banana", "Tea"].includes(f.name));
  const open = (f: KnownFood) => {
    const quantity = f.unit === "g" ? 100 : typed && typed.unit !== "g" ? typed.quantity : 1;
    setDraft({ name: f.name, meal, quantity, unit: f.unit, ...portion(f, quantity) });
  };
  return (
    <div className="editor food-editor">
      <div className="editor-title">
        <h2>{food ? "Edit food" : draft ? "How much?" : "What did you eat?"}</h2>
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      {draft ? (
        <Details start={draft} own={own} isNew={!food} onRemove={onRemove} onSave={(fields) => onSave([{ ...fields, id: food?.id ?? newId(), day }])} />
      ) : (
        <>
          <MealSwitch meal={meal} onChange={setMeal} />
          <FoodLine own={own} line={line} onLine={setLine} autoFocus onAdd={(items) => onSave(items.map((f) => ({ ...f, id: newId(), day, meal })))} />
          {ideas.length > 0 && <h3>{typed ? "Did you mean" : usual.length ? "What you often eat" : "To begin with"}</h3>}
          <div className="options food-ideas">
            {ideas.map((f) => (
              <button key={f.name} type="button" onClick={() => open(f)}><span>{f.name}</span><small>{f.unit === "g" ? `${number(f.kcal * 100, 0)} kcal in 100 g` : `${number(f.kcal, 0)} kcal${f.unit ? ` a ${f.unit}` : ""}`}</small><ForwardIcon /></button>
            ))}
            <button type="button" onClick={() => setDraft({ name: typed && typed.kcal === null ? typed.name : "", meal, quantity: typed?.quantity ?? 1, unit: typed?.unit ?? "", ...NOTHING, kcal: null })}><EditIcon /><span>Fill it in yourself</span></button>
          </div>
          <p className="icon-hint">The values Hisaab knows are estimates for a usual portion. Correct one, and it is remembered.</p>
        </>
      )}
    </div>
  );
}
