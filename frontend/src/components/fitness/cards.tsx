import { useMemo, useState, type ReactNode } from "react";
import {
  beats, bestBefore, bestOf, countSets, history, inWeek, lastDays, latestWeight, MEALS, number, on, quantityName, real, same, setName, STARTERS, totalOf, usedExercises, volume,
} from "../../fitness";
import { weekOf } from "../../jobs";
import { addDays, dayName, toDate, today } from "../../tasks";
import type { Fitness, FitnessGoals, Food, Meal, Routine, Workout } from "../../types";
import { Card } from "../expenses/Overview";
import {
  AwardIcon, BreakfastIcon, CloseIcon, DinnerIcon, EditIcon, ExpandIcon, FitnessIcon, MealIcon, PlayIcon, PlusIcon, ScaleIcon, SnackIcon, SunIcon, TargetIcon, TrendIcon,
} from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Options } from "../ui/Options";
import { Bars, Trend, type Point } from "./charts";
import { NumberField } from "./NumberField";

const DAYS = 14;
const WEEKS = 12;
/** So that a few bars at the end don't stand alone. */
const FEWEST_WEEKS = 6;
const plural = (n: number, one: string) => `${number(n, 0)} ${one}${n === 1 ? "" : "s"}`;

const MACROS = [["protein", "Protein", 4, "c-blue"], ["carbs", "Carbs", 4, "c-yellow"], ["fat", "Fat", 9, "c-magenta"]] as const;
const RING = 2 * Math.PI * 52;

/** The numbers of a day next to the goals, if there are any. */
export function Eaten({ total, goals }: { total: ReturnType<typeof totalOf>; goals: FitnessGoals }) {
  const left = goals.kcal === null ? null : goals.kcal - total.kcal;
  const share = goals.kcal ? Math.min(total.kcal / goals.kcal, 1) : 0;
  const parts = MACROS.map(([key, name, kcal, colour]) => ({ key, name, colour, grams: total[key], kcal: total[key] * kcal }));
  const known = parts.some((p) => p.kcal > 0);
  return (
    <div className="eaten">
      <div className="kcal-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" />
          {share > 0 && <circle className="filled" cx="60" cy="60" r="52" strokeDasharray={`${share * RING} ${RING}`} />}
        </svg>
        <p><strong>{number(total.kcal, 0)}</strong><small>{goals.kcal ? `of ${number(goals.kcal, 0)} kcal` : "kcal"}</small></p>
      </div>
      <div className="macros">
        {left !== null && <p className="left"><b>{number(Math.abs(left), 0)} kcal</b> {left >= 0 ? "left" : "over your goal"}</p>}
        <div className="macro-bar" title="Where the calories come from">{known ? parts.map((p) => p.kcal > 0 && <i key={p.key} className={p.colour} style={{ flexGrow: p.kcal }} />) : <i />}</div>
        <dl>
          {parts.map((p) => (
            <div key={p.key} className={p.colour}><dt>{p.name}</dt><dd>{number(p.grams, 0)}{p.key === "protein" && goals.protein ? <em> / {goals.protein}</em> : ""} g</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export const MEAL_LOOKS: Record<Meal, { icon: ReactNode; colour: string }> = {
  breakfast: { icon: <BreakfastIcon />, colour: "c-yellow" },
  lunch: { icon: <SunIcon />, colour: "c-orange" },
  snack: { icon: <SnackIcon />, colour: "c-magenta" },
  dinner: { icon: <DinnerIcon />, colour: "c-violet" },
};

/** The four meals of a day, to add to. */
export function MealTiles({ eaten, onAdd }: { eaten: Food[]; onAdd: (meal: Meal) => void }) {
  return (
    <div className="meal-tiles">
      {(Object.keys(MEALS) as Meal[]).map((meal) => {
        const items = eaten.filter((f) => f.meal === meal).reverse();
        return (
          <button key={meal} onClick={() => onAdd(meal)} aria-label={`Add to ${MEALS[meal].toLowerCase()}`}>
            <span className={`category-icon ${MEAL_LOOKS[meal].colour}`}>{MEAL_LOOKS[meal].icon}</span>
            <PlusIcon />
            <strong>{MEALS[meal]}</strong>
            <small>{items.length ? <><b>{number(totalOf(items).kcal, 0)} kcal</b> {items.map((f) => f.name).join(", ")}</> : "Nothing yet"}</small>
          </button>
        );
      })}
    </div>
  );
}

/** One meal, with everything in it. */
export function MealCard({ meal, items, active, onAdd, onOpen }: { meal: Meal; items: Food[]; active?: string; onAdd: () => void; onOpen: (food: Food) => void }) {
  const { icon, colour } = MEAL_LOOKS[meal];
  return (
    <section className="money-card meal-card" aria-label={MEALS[meal]}>
      <header>
        <h2><span className={`category-icon ${colour}`}>{icon}</span><span>{MEALS[meal]}<small>{items.length ? `${number(totalOf(items).kcal, 0)} kcal` : "Nothing yet"}</small></span></h2>
        <button className="icon-button" aria-label={`Add to ${MEALS[meal].toLowerCase()}`} title="Add" onClick={onAdd}><PlusIcon /></button>
      </header>
      {items.length > 0 && (
        <ul className="entries">
          {items.map((f) => (
            <li key={f.id}>
              <button className={active === f.id ? "entry active" : "entry"} onClick={() => onOpen(f)}>
                <span className="entry-text"><strong>{f.name}</strong><small>{[quantityName(f), f.protein && `${number(f.protein)} g protein`].filter(Boolean).join(" · ")}</small></span>
                <span className="entry-amount">{number(f.kcal, 0)} kcal</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What the last two weeks were like. Press a day to see it. */
export function FoodDays({ fitness, onDay }: { fitness: Fitness; onDay: (day: string) => void }) {
  const { food, goals } = fitness;
  const days = useMemo(() => lastDays(food, DAYS), [food]);
  const points = useMemo<Point[]>(() => days.map(({ day, total }) => ({ day, value: total?.kcal ?? null, text: total ? `${number(total.kcal, 0)} kcal, ${number(total.protein, 0)} g protein` : undefined })), [days]);
  // Today isn't over yet.
  const full = days.filter((d) => d.total && d.day !== today());
  const average = (key: "kcal" | "protein") => number(full.reduce((n, d) => n + d.total![key], 0) / full.length, 0);
  if (!points.some((p) => p.value !== null)) return null;
  return (
    <Card title="The last two weeks" icon={<MealIcon />}>
      <Bars points={points} unit="kcal" goal={goals.kcal} label="Calories by day" colour="c-orange" onPick={onDay} />
      {full.length > 0 && <p className="card-note">On the {plural(full.length, "day")} you noted, {average("kcal")} kcal and {average("protein")} g protein on average</p>}
    </Card>
  );
}

/** Your body weight: today's, and how it has changed. */
export function WeightCard({ weights, onWeigh, chart }: { weights: Fitness["weights"]; onWeigh: (day: string, kg: number | null) => void; chart?: boolean }) {
  const now = today();
  const latest = latestWeight(weights);
  const [typed, setTyped] = useState<number | null>(null);
  const points = useMemo<Point[]>(() => Object.entries(weights).sort().map(([day, value]) => ({ day, value })), [weights]);
  const before = points.filter((p) => p.day <= addDays(now, -28)).at(-1) ?? points[0];
  const change = latest && before && before.day !== latest.day ? latest.kg - before.value! : null;
  return (
    <Card title="Body weight" icon={<ScaleIcon />}>
      {latest && (
        <>
          <p className="hero">{number(latest.kg)} <small>kg{latest.day !== now && `, ${dayName(latest.day)}`}</small></p>
          {change !== null && <p className="compare">{Math.abs(change) < 0.05 ? "The same as" : <><b>{change > 0 ? "↑" : "↓"} {number(Math.abs(change))} kg</b> since</>} {toDate(before.day).toLocaleDateString([], { day: "numeric", month: "short" })}</p>}
        </>
      )}
      {chart && points.length > 1 && <Trend points={points} unit="kg" label="Body weight" />}
      <form className="weigh" onSubmit={(e) => { e.preventDefault(); if (typed && typed >= 20) { onWeigh(now, typed); setTyped(null); } }}>
        <label><NumberField value={typed} max={500} label="Your weight today" placeholder={weights[now] ? "Correct today’s" : "Today’s weight"} onChange={setTyped} />kg</label>
        <button type="submit" className="pill" disabled={!typed || typed < 20}>Save</button>
        {weights[now] !== undefined && <button type="button" className="icon-button" aria-label="Remove today’s weight" title="Remove today’s" onClick={() => onWeigh(now, null)}><CloseIcon /></button>}
      </form>
    </Card>
  );
}

const weekTitle = (monday: string) => `${toDate(monday).toLocaleDateString([], { day: "numeric", month: "short" })} – ${toDate(addDays(monday, 6)).toLocaleDateString([], { day: "numeric", month: "short" })}`;

export function WorkoutWeeks({ workouts }: { workouts: Workout[] }) {
  const points = useMemo<Point[]>(() => Array.from({ length: WEEKS }, (_, i) => addDays(weekOf(today()), 7 * (i - WEEKS + 1))).filter((monday, i) =>
    i >= WEEKS - FEWEST_WEEKS || workouts.some((w) => weekOf(w.day) <= monday)).map((monday) => {
    const done = inWeek(workouts, monday);
    const lifted = done.reduce((n, w) => n + volume(w), 0);
    return { day: monday, value: done.length, text: `${plural(done.length, "workout")}${lifted ? `, ${number(lifted, 0)} kg lifted` : ""}` };
  }), [workouts]);
  return <Card title="Workouts a week" icon={<TrendIcon />}><Bars points={points} unit="workouts" title={weekTitle} label="Workouts by week" /></Card>;
}

/** How one exercise has gone. */
export function ExerciseProgress({ workouts }: { workouts: Workout[] }) {
  const used = useMemo(() => usedExercises(workouts), [workouts]);
  const [name, setName_] = useState<string | null>(null);
  const picker = usePopover();
  const chosen = used.find((e) => e.name === name) ?? used[0];
  const past = useMemo(() => (chosen ? history(workouts, chosen.name) : []), [workouts, chosen]);
  // What tells the most: the weight if there is any, and the distance for a run.
  const by = past.some((p) => p.best.weight) ? "weight" : past.some((p) => p.best.km) ? "km" : chosen?.kind === "time" ? "seconds" : "reps";
  const points = useMemo<Point[]>(() => past.map(({ day, best }) => ({ day, value: by === "seconds" ? (best.seconds ?? 0) / 60 : best[by] ?? 0, text: setName(best) + (best.weight ? " (kg)" : "") })), [past, by]);
  if (!chosen) return null;
  const best = bestOf(past.map((p) => p.best))!;
  return (
    <Card title="Your exercises" icon={<AwardIcon />}>
      <button className="choice set" {...picker.trigger} aria-label={`Exercise: ${chosen.name}`}><FitnessIcon /><span>{chosen.name}</span><ExpandIcon /></button>
      {picker.anchor && (
        <Popover anchor={picker.anchor} label="Exercise" onClose={picker.close}>
          <div className="picker category-options"><Options label="Exercise" value={chosen.name} options={used.map((e) => ({ value: e.name, label: e.name, hint: `${e.times}×` }))} onPick={(n) => { setName_(n); picker.close(); }} /></div>
        </Popover>
      )}
      <div className="summary"><dl>
        <div><dt>Best</dt><dd>{setName(best)}</dd></div>
        <div><dt>Last time</dt><dd>{setName(past.at(-1)!.best)}</dd></div>
        <div><dt>Done</dt><dd>{plural(past.length, "time")}</dd></div>
      </dl></div>
      {points.length > 1 ? <Trend points={points} unit={{ weight: "kg", km: "km", seconds: "min", reps: "reps" }[by]} label={`Best set of ${chosen.name}`} colour="c-violet" />
        : <p className="money-empty">Do it once more, and see here how it changes.</p>}
      <p className="card-note">{{ weight: "The heaviest set of each workout, in kilograms", km: "The longest distance of each workout, in kilometres", seconds: "The longest set of each workout, in minutes", reps: "The most reps in one set of each workout" }[by]}</p>
    </Card>
  );
}

/** How many exercises of a workout to show in a list. */
const SHOWN = 4;

export function WorkoutRow({ workout, workouts, active, onOpen }: { workout: Workout; workouts: Workout[]; active?: boolean; onOpen: (workout: Workout) => void }) {
  const sets = countSets(workout);
  const lifted = volume(workout);
  const lines = useMemo(() => workout.exercises.flatMap((e) => {
    const [best, before] = [bestOf(e.sets), bestBefore(workouts, e.name, workout)];
    return best ? [{ name: e.name, best, record: !!before && beats(best, before) }] : [];
  }), [workout, workouts]);
  return (
    <li>
      <button className={active ? "entry workout-row active" : "entry workout-row"} onClick={() => onOpen(workout)}>
        <span className="category-icon c-violet"><FitnessIcon /></span>
        <span className="entry-text">
          <strong>{workout.name}</strong>
          <small>{dayName(workout.day)}{sets > 0 ? ` · ${plural(sets, "set")}${lifted > 0 ? ` · ${number(lifted, 0)} kg` : ""}` : " · Nothing noted yet"}</small>
        </span>
        {lines.length > 0 && (
          <span className="lifts">
            {lines.slice(0, SHOWN).map((l) => <span key={l.name} className={l.record ? "record" : ""} title={l.record ? "New best" : undefined}>{l.record && <AwardIcon />}<em>{l.name}</em> {setName(l.best)}{l.record && <span className="sr-only">, new best</span>}</span>)}
            {lines.length > SHOWN && <span>+{lines.length - SHOWN}</span>}
          </span>
        )}
      </button>
    </li>
  );
}

/** Routines to start from, the next one in turn first. Without any, some to begin with. */
export function RoutineTiles({ routines, workouts, open, onStart, onEdit, onEmpty, onStarter }: {
  /** In turn. */
  routines: Routine[];
  workouts: Workout[];
  /** The one whose workout or details are open. */
  open?: string;
  onStart: (routine: Routine) => void;
  onEdit: (routine: Routine) => void;
  onEmpty: () => void;
  onStarter: (starter: Omit<Routine, "id">) => void;
}) {
  const names = (r: Pick<Routine, "exercises">) => r.exercises.map((e) => e.name).join(", ");
  return (
    <ul className="routine-tiles">
      {routines.map((r, i) => {
        const last = real(workouts).find((w) => same(w.name, r.name));
        const next = i === 0 && routines.length > 1;
        return (
          <li key={r.id} className={r.id === open ? "open" : ""}>
            <button className="tile" onClick={() => onStart(r)} aria-label={`Start ${r.name}`} aria-current={r.id === open || undefined}>
              <span className="play"><PlayIcon /></span>
              <strong>{r.name}</strong>
              <small>{names(r)}</small>
              <em className={next ? "turn" : ""}>{next ? "Next up" : last ? `Last: ${dayName(last.day)}` : "Not done yet"}</em>
            </button>
            <button className="icon-button" aria-label={`Edit ${r.name}`} title="Edit" onClick={() => onEdit(r)}><EditIcon /></button>
          </li>
        );
      })}
      {!routines.length && STARTERS.map((s) => (
        <li key={s.name}><button className="tile" onClick={() => onStarter(s)} aria-label={`Add the routine ${s.name}`}><span className="play"><PlusIcon /></span><strong>{s.name}</strong><small>{names(s)}</small><em>Ready-made</em></button></li>
      ))}
      <li className="blank-tile"><button className="tile" onClick={onEmpty}><span className="play"><PlusIcon /></span><strong>Empty workout</strong><small>Add exercises as you go</small></button></li>
    </ul>
  );
}

/** This week in three numbers. */
export function WeekNumbers({ workouts }: { workouts: Workout[] }) {
  const done = inWeek(workouts, weekOf(today()));
  return (
    <Card title="This week" icon={<FitnessIcon />}>
      <WeekStrip workouts={workouts} />
      <div className="summary three"><dl>
        <div><dt>Workouts</dt><dd>{done.length}</dd></div>
        <div><dt>Sets</dt><dd>{done.reduce((n, w) => n + countSets(w), 0)}</dd></div>
        <div><dt>Lifted</dt><dd>{number(done.reduce((n, w) => n + volume(w), 0), 0)} kg</dd></div>
      </dl></div>
    </Card>
  );
}

/** Which days of this week you trained. */
export function WeekStrip({ workouts }: { workouts: Workout[] }) {
  const monday = weekOf(today());
  const done = real(workouts);
  return (
    <ol className="fitness-week c-violet" aria-label="This week">
      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
        const names = on(done, day).map((w) => w.name).join(", ");
        return (
          <li key={day} className={["habit-day", names && "done", day === today() && "now"].filter(Boolean).join(" ")} title={names || undefined}>
            <small aria-hidden="true">{toDate(day).toLocaleDateString([], { weekday: "narrow" })}</small>
            <span>{names ? <FitnessIcon /> : toDate(day).getDate()}</span><span className="sr-only">{dayName(day)}: {names || "no workout"}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function GoalsForm({ goals, onSave }: { goals: FitnessGoals; onSave: (goals: FitnessGoals) => void }) {
  const [form, setForm] = useState(goals);
  const low = form.kcal !== null && form.kcal < 1000;
  return (
    <form className="picker goals-form" onSubmit={(e) => { e.preventDefault(); if (!low) onSave({ kcal: form.kcal, protein: form.protein || null }); }}>
      <h2><TargetIcon />Goals for a day</h2>
      <label>Calories<span><NumberField whole max={10_000} value={form.kcal} label="Calories a day" placeholder="None" onChange={(kcal) => setForm({ ...form, kcal })} />kcal</span></label>
      <label>Protein<span><NumberField whole max={500} value={form.protein} label="Protein a day, in grams" placeholder="None" onChange={(protein) => setForm({ ...form, protein })} />g</span></label>
      <p className="picker-note">{low ? "Choose at least 1,000 kcal." : "Leave them empty to only keep track. A doctor or dietitian can tell you what suits you."}</p>
      <button type="submit" className="primary-button" disabled={low}>Save goals</button>
    </form>
  );
}
