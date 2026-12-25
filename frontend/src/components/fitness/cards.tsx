import { useMemo, useState } from "react";
import {
  bestBefore, bestOf, countSets, doneSets, history, inWeek, lastDays, latestWeight, number, on, real, setName, totalOf, usedExercises, volume,
} from "../../fitness";
import { weekOf } from "../../jobs";
import { addDays, dayName, toDate, today } from "../../tasks";
import type { Fitness, FitnessGoals, Workout } from "../../types";
import { Card } from "../expenses/Overview";
import { AwardIcon, CloseIcon, ExpandIcon, FitnessIcon, MealIcon, ScaleIcon, TargetIcon, TrendIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Options } from "../ui/Options";
import { Bars, Trend, type Point } from "./charts";
import { NumberField } from "./NumberField";

const DAYS = 14;
const WEEKS = 12;
const plural = (n: number, one: string) => `${number(n, 0)} ${one}${n === 1 ? "" : "s"}`;

/** The numbers of a day next to the goals, if there are any. */
export function Eaten({ total, goals }: { total: ReturnType<typeof totalOf>; goals: FitnessGoals }) {
  const left = goals.kcal === null ? null : goals.kcal - total.kcal;
  return (
    <div className="eaten summary">
      <p className="hero">{number(total.kcal, 0)} <small>{goals.kcal ? `of ${number(goals.kcal, 0)} kcal` : "kcal"}</small></p>
      {goals.kcal !== null && (
        <>
          <div className="meter-bar"><i style={{ width: `${Math.min((total.kcal / goals.kcal) * 100, 100)}%` }} /></div>
          <p className="compare">{left! >= 0 ? `${number(left!, 0)} kcal left` : `${number(-left!, 0)} kcal over your goal`}</p>
        </>
      )}
      <dl>
        <div><dt>Protein</dt><dd>{number(total.protein, 0)}{goals.protein ? <em>/{goals.protein}</em> : ""} g</dd></div>
        <div><dt>Carbs</dt><dd>{number(total.carbs, 0)} g</dd></div>
        <div><dt>Fat</dt><dd>{number(total.fat, 0)} g</dd></div>
      </dl>
    </div>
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
  const points = useMemo<Point[]>(() => Array.from({ length: WEEKS }, (_, i) => {
    const monday = addDays(weekOf(today()), 7 * (i - WEEKS + 1));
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

/** "Bench press, Squat and 3 more". */
const exerciseNames = (workout: Workout) => {
  const names = workout.exercises.filter((e) => doneSets(e).length).map((e) => e.name);
  return names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
};
export function WorkoutRow({ workout, workouts, active, onOpen }: { workout: Workout; workouts: Workout[]; active?: boolean; onOpen: (workout: Workout) => void }) {
  const sets = countSets(workout);
  const lifted = volume(workout);
  const records = useMemo(() => workout.exercises.filter((e) => {
    const [best, before] = [bestOf(e.sets), bestBefore(workouts, e.name, workout)];
    return best && before && bestOf([before, best]) === best;
  }).length, [workout, workouts]);
  return (
    <li>
      <button className={active ? "entry active" : "entry"} onClick={() => onOpen(workout)}>
        <span className="category-icon c-violet"><FitnessIcon /></span>
        <span className="entry-text">
          <strong>{workout.name}</strong>
          <small>{sets ? exerciseNames(workout) : "Nothing noted yet"}</small>
          {sets > 0 && <small>{plural(sets, "set")}{lifted > 0 && `, ${number(lifted, 0)} kg`}{records > 0 && <span className="records"><AwardIcon />{plural(records, "new best")}</span>}</small>}
        </span>
        <span className="day-total">{dayName(workout.day)}</span>
      </button>
    </li>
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
