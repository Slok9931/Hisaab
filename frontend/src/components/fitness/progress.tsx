import { useMemo, useState, type ReactNode } from "react";
import {
  countSets, durationName, history, inWeek, lastDays, muscleSets, number, real, setName, totalOf, usedExercises, volume, type Best,
} from "../../fitness";
import { weekOf } from "../../jobs";
import { addDays, dayName, toDate, today } from "../../tasks";
import type { Fitness, Workout, WorkoutSet } from "../../types";
import { Card } from "../expenses/Overview";
import { AwardIcon, CalendarIcon, FitnessIcon, HabitsIcon, MealIcon, ScaleIcon, TargetIcon, TrendIcon } from "../Icons";
import { Bars, Trend, type Line, type Point } from "./charts";

export const PERIODS = { month: { name: "4 weeks", days: 28 }, quarter: { name: "3 months", days: 91 }, year: { name: "1 year", days: 364 } };
export type Period = keyof typeof PERIODS;

const plural = (n: number, one: string) => `${number(n, 0)} ${one}${n === 1 ? "" : "s"}`;
const within = <T extends { day: string }>(items: T[], from: string, before = "9999") => items.filter((i) => i.day >= from && i.day < before);
const shortDay = (day: string) => toDate(day).toLocaleDateString([], { day: "numeric", month: "short" });

/** How many weeks in a row, up to now, had a workout. This one may still get one. */
function weeksInARow(workouts: Workout[]) {
  const weeks = new Set(real(workouts).map((w) => weekOf(w.day)));
  let at = weekOf(today());
  if (!weeks.has(at)) at = addDays(at, -7);
  let count = 0;
  for (; weeks.has(at); at = addDays(at, -7)) count++;
  return count;
}

/** The period in four numbers, next to the one before if you trained then. */
export function Numbers({ workouts, records, from, days }: { workouts: Workout[]; records: Best[]; from: string; days: number }) {
  const start = addDays(from, -days);
  const [now, before] = [within(real(workouts), from), within(real(workouts), start, from)];
  const lifted = (list: Workout[]) => list.reduce((n, w) => n + volume(w), 0);
  const compare = (value: number, old: number, unit = "") => {
    if (!before.length) return null;
    const change = value - old;
    return change ? `${number(Math.abs(change), 0)}${unit} ${change > 0 ? "more" : unit ? "less" : "fewer"} than before` : "The same as before";
  };
  const row = weeksInARow(workouts);
  const tiles: { icon: ReactNode; colour: string; value: string; unit?: string; name: string; note: string }[] = [
    { icon: <FitnessIcon />, colour: "c-violet", value: number(now.length, 0), name: now.length === 1 ? "workout" : "workouts", note: compare(now.length, before.length) ?? plural(now.reduce((n, w) => n + countSets(w), 0), "set") },
    { icon: <ScaleIcon />, colour: "c-blue", value: number(lifted(now), 0), unit: "kg", name: "lifted", note: compare(lifted(now), lifted(before), " kg") ?? (now.length ? `${number(lifted(now) / now.length, 0)} kg a workout` : "Nothing yet") },
    { icon: <AwardIcon />, colour: "c-orange", value: number(within(records, from).length, 0), name: within(records, from).length === 1 ? "new best" : "new bests", note: compare(within(records, from).length, within(records, start, from).length) ?? "Sets that beat all earlier ones" },
    { icon: <HabitsIcon />, colour: "c-red", value: number(row, 0), name: row === 1 ? "week in a row" : "weeks in a row", note: row ? "With at least one workout" : "Train this week to start" },
  ];
  return (
    <ul className="progress-numbers">
      {tiles.map((t) => (
        <li key={t.colour}><span className={`category-icon ${t.colour}`}>{t.icon}</span><p><strong>{t.value}{t.unit && <small> {t.unit}</small>}</strong> {t.name}</p><small>{t.note}</small></li>
      ))}
    </ul>
  );
}

/** What tells the most: the weight if there is any, the distance for a run. */
function measure(sets: WorkoutSet[]) {
  if (sets.some((s) => s.weight)) return { unit: "kg", of: (s: WorkoutSet) => s.weight ?? 0, note: "The heaviest set of each workout, in kilograms" };
  if (sets.some((s) => s.km)) return { unit: "km", of: (s: WorkoutSet) => s.km ?? 0, note: "The longest distance of each workout, in kilometres" };
  if (sets.some((s) => s.seconds)) return { unit: "min", of: (s: WorkoutSet) => (s.seconds ?? 0) / 60, note: "The longest set of each workout, in minutes" };
  return { unit: "reps", of: (s: WorkoutSet) => s.reps ?? 0, note: "The most reps in one set of each workout" };
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="spark" />;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const at = (v: number, i: number) => `${2 + (i / (values.length - 1)) * 60},${high === low ? 12 : 21 - ((v - low) / (high - low)) * 18}`;
  return <svg className="spark" viewBox="0 0 64 24" aria-hidden="true"><polyline points={values.map(at).join(" ")} /></svg>;
}

const SHOWN = 6;

/** Every exercise with how it went. Press one to see it above. */
export function Exercises({ workouts, from }: { workouts: Workout[]; from: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => usedExercises(within(workouts, from)).map(({ name }) => {
    const past = within(history(workouts, name), from);
    const by = measure(past.map((p) => p.best));
    return { name, past, by, values: past.map((p) => by.of(p.best)) };
  }), [workouts, from]);
  const chosen = rows.find((r) => r.name === picked) ?? rows[0];
  const points = useMemo<Point[]>(() => chosen?.past.map(({ day, best }, i) => ({ day, value: chosen.values[i], text: setName(best) + (best.weight ? " (kg)" : "") })) ?? [], [chosen]);
  if (!chosen) return <Card title="Your exercises" icon={<TrendIcon />}><p className="money-empty">No workouts in this time. Choose a longer one above.</p></Card>;
  const changeOf = ({ values, by }: typeof chosen) => (values.length > 1 ? { by: Math.round((values.at(-1)! - values[0]) * 100) / 100, unit: by.unit } : null);
  return (
    <Card title="Your exercises" icon={<TrendIcon />}>
      <div className="chosen-exercise"><h3>{chosen.name}</h3><p>{setName(chosen.past.at(-1)!.best)}<small> {dayName(chosen.past.at(-1)!.day)}</small></p></div>
      {points.length > 1 ? <><Trend points={points} unit={chosen.by.unit} label={`Best set of ${chosen.name}`} colour="c-violet" /><p className="card-note">{chosen.by.note}</p></>
        : <p className="money-empty">Done once in this time. Do it again, and see here how it changes.</p>}
      <ul className="exercise-rows">
        {(all ? rows : rows.slice(0, SHOWN)).map((r) => {
          const change = changeOf(r);
          return (
            <li key={r.name}>
              <button aria-pressed={r === chosen} onClick={() => setPicked(r.name)}>
                <span><strong>{r.name}</strong><small>{plural(r.past.length, "time")}</small></span>
                <Spark values={r.values} />
                <span className="now">{setName(r.past.at(-1)!.best)}
                  <small className={change && change.by > 0 ? "up" : ""}>{!change ? "No trend yet" : !change.by ? "No change" : `${change.by > 0 ? "↑" : "↓"} ${number(Math.abs(change.by))} ${change.unit}`}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && <button className="add-section" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </Card>
  );
}

const BESTS = 5;
export function NewBests({ records, from }: { records: Best[]; from: string }) {
  const recent = within(records, from).slice(-BESTS).reverse();
  return (
    <Card title="New bests" icon={<AwardIcon />}>
      {recent.length ? (
        <ul className="bests">
          {recent.map((r) => (
            <li key={r.day + r.name}><span className="category-icon c-orange"><AwardIcon /></span><span><strong>{r.name}</strong><small>{dayName(r.day)}</small></span><span className="now">{setName(r.set)}<small>was {setName(r.before)}</small></span></li>
          ))}
        </ul>
      ) : <p className="money-empty">Beat an earlier set, with more weight or more reps, and it shows up here.</p>}
    </Card>
  );
}

/** Sets by muscle group, so that you see what is left out. */
export function Muscles({ workouts, from }: { workouts: Workout[]; from: string }) {
  const { groups, cardio } = useMemo(() => muscleSets(within(workouts, from)), [workouts, from]);
  const most = Math.max(...groups.map((g) => g.sets), 1);
  const missing = groups.filter((g) => !g.sets).map((g) => g.name.toLowerCase());
  return (
    <Card title="Muscles trained" icon={<TargetIcon />}>
      <ul className="muscles">
        {groups.map((g) => <li key={g.name}><span>{g.name}</span><i><i style={{ width: `${(g.sets / most) * 100}%` }} /></i><b className={g.sets ? "" : "none"}>{g.sets ? plural(g.sets, "set") : "None"}</b></li>)}
      </ul>
      <p className="card-note">{missing.length && missing.length < groups.length ? `Nothing for ${new Intl.ListFormat("en", { type: "conjunction" }).format(missing)} in this time. ` : ""}{cardio ? `Cardio: ${durationName(cardio)}.` : ""}</p>
    </Card>
  );
}

const CALENDAR_WEEKS = 26;
/** The last half a year, a square for each day. */
export function TrainingDays({ workouts }: { workouts: Workout[] }) {
  const sets = useMemo(() => {
    const days = new Map<string, number>();
    for (const w of real(workouts)) days.set(w.day, (days.get(w.day) ?? 0) + countSets(w));
    return days;
  }, [workouts]);
  const now = today();
  const first = addDays(weekOf(now), -7 * (CALENDAR_WEEKS - 1));
  const mondays = Array.from({ length: CALENDAR_WEEKS }, (_, i) => addDays(first, i * 7));
  const trained = [...sets.keys()].filter((d) => d >= first);
  const most = Math.max(...trained.map((d) => sets.get(d)!), 1);
  const by = trained.reduce<number[]>((n, d) => { n[toDate(d).getDay()]++; return n; }, Array(7).fill(0));
  const top = by.indexOf(Math.max(...by));
  // Only from the first one on, as you may have begun lately.
  const since = trained.length ? trained.reduce((a, b) => (a < b ? a : b)) : now;
  const weeks = mondays.filter((m) => m >= weekOf(since));
  const average = weeks.reduce((n, m) => n + inWeek(workouts, m).length, 0) / Math.max(weeks.length, 1);
  return (
    <Card title="Training days" icon={<CalendarIcon />}>
      <div className="training" role="img" aria-label={`${plural(trained.length, "training day")} since ${shortDay(first)}`}>
        {mondays.map((monday, i) => (
          <div key={monday}>
            <small>{(i === 0 ? monday.slice(5, 7) === mondays[2].slice(5, 7) : monday.slice(5, 7) !== mondays[i - 1].slice(5, 7)) && i < CALENDAR_WEEKS - 1 ? toDate(monday).toLocaleDateString([], { month: "short" }) : ""}</small>
            {Array.from({ length: 7 }, (_, d) => addDays(monday, d)).map((day) => {
              const done = sets.get(day);
              return <i key={day} className={day > now ? "later" : done ? "done" : ""} style={done ? { opacity: 0.45 + 0.55 * (done / most) } : undefined} title={day > now ? undefined : `${dayName(day)}: ${done ? plural(done, "set") : "no workout"}`} />;
            })}
          </div>
        ))}
      </div>
      <p className="card-note">{plural(trained.length, "training day")} in the last half year, {number(average)} workouts a week{trained.length >= 6 && `, most often on ${toDate(addDays("2026-01-04", top)).toLocaleDateString("en", { weekday: "long" })}s`}. Darker days had more sets.</p>
    </Card>
  );
}

/** So that a few bars don't stand alone. */
const FEWEST_WEEKS = 6;

const PROTEIN: Line = { bars: "Calories", name: "Protein", unit: "g", colour: "c-blue" };

/** What you ate on average. By day for a month, and else by week. */
export function FoodProgress({ fitness, from, days, onDay }: { fitness: Fitness; from: string; days: number; onDay: (day: string) => void }) {
  const { food, goals } = fitness;
  const daily = days <= 31;
  const known = useMemo(() => lastDays(within(food, from), Math.min(days, 120)), [food, from, days]);
  // Today isn't over yet.
  const full = known.filter((d) => d.total && d.day !== today());
  const mean = (list: typeof known, key: "kcal" | "protein") => list.reduce((n, d) => n + d.total![key], 0) / (list.length || 1);
  const points = useMemo<Point[]>(() => {
    if (daily) return known.map(({ day, total }) => ({ day, value: total?.kcal ?? null, second: total?.protein ?? null, text: total ? `${number(total.kcal, 0)} kcal, ${number(total.protein, 0)} g protein` : undefined }));
    const first = known.find((d) => d.total)?.day ?? from;
    return [...new Set(known.map((d) => weekOf(d.day)))].filter((monday) => monday >= weekOf(first) || monday > addDays(today(), -7 * FEWEST_WEEKS)).map((monday) => {
      const list = known.filter((d) => d.total && d.day !== today() && weekOf(d.day) === monday);
      return { day: monday, value: list.length ? mean(list, "kcal") : null, second: list.length ? mean(list, "protein") : null, text: `${number(mean(list, "kcal"), 0)} kcal a day, ${number(mean(list, "protein"), 0)} g protein` };
    });
  }, [known, daily, from]);
  if (!full.length && !totalOf(within(food, from)).kcal) return <Card title="Food" icon={<MealIcon />}><p className="money-empty">Note what you eat, and see here how your days compare with your goals.</p></Card>;
  const reached = goals.protein ? full.filter((d) => d.total!.protein >= goals.protein!).length : 0;
  return (
    <Card title="Food" icon={<MealIcon />}>
      {full.length > 0 && (
        <div className="summary three"><dl>
          <div><dt>Calories</dt><dd>{number(mean(full, "kcal"), 0)}{goals.kcal && <em> / {number(goals.kcal, 0)}</em>}</dd></div>
          <div><dt>Protein</dt><dd>{number(mean(full, "protein"), 0)} g{goals.protein && <em> / {goals.protein} g</em>}</dd></div>
          <div><dt>{goals.protein ? "Protein goal" : "Noted"}</dt><dd>{goals.protein ? <>{reached}<em> of {plural(full.length, "day")}</em></> : plural(full.length, "day")}</dd></div>
        </dl></div>
      )}
      <Bars points={points} line={PROTEIN} unit="kcal" goal={goals.kcal} label={daily ? "Calories and protein by day" : "Calories and protein a day, by week"} colour="c-orange" title={daily ? dayName : (d) => `Week of ${shortDay(d)}`} onPick={daily ? onDay : undefined} />
      <p className="card-note">{daily ? "What you ate a day on average, and the calories and protein by day. Press a day to open it." : "What you ate a day on average, by week. Food is kept in view for 120 days."}</p>
    </Card>
  );
}
