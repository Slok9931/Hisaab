import { FOODS, type KnownFood } from "./foods";
import { weekOf } from "./jobs";
import { addDays, today } from "./tasks";
import type { Exercise, ExerciseKind, Fitness, Food, Habit, Macros, Meal, Routine, Workout, WorkoutSet } from "./types";

export const newId = () => crypto.randomUUID().replaceAll("-", "");
/** As far back as the server keeps showing them. */
export const FIRST_FOOD_DAY = () => addDays(today(), -119);
export const FIRST_WORKOUT_DAY = () => addDays(today(), -730);

const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
export const number = (value: number, digits = 1) => round(value, digits).toLocaleString("en-IN");
/** What was typed, or null if it isn't a number. */
export function readNumber(text: string) {
  const value = Number(text.replace(",", "."));
  return text.trim() && Number.isFinite(value) && value >= 0 ? value : null;
}

// Exercises

const GROUPS: Record<string, string> = {
  Chest: "Bench press, Incline bench press, Decline bench press, Dumbbell press, Incline dumbbell press, Chest press machine, Cable fly, Dumbbell fly, Pec deck, Push-ups, Dips",
  Back: "Deadlift, Barbell row, Dumbbell row, Lat pulldown, Seated cable row, T-bar row, Pull-ups, Chin-ups, Face pull, Back extension, Shrugs",
  Shoulders: "Overhead press, Dumbbell shoulder press, Arnold press, Lateral raise, Front raise, Rear delt fly, Upright row",
  Arms: "Barbell curl, Dumbbell curl, Hammer curl, Preacher curl, Cable curl, Tricep pushdown, Overhead tricep extension, Skull crusher, Close-grip bench press, Wrist curl",
  Legs: "Squat, Front squat, Leg press, Romanian deadlift, Lunges, Bulgarian split squat, Leg extension, Leg curl, Hip thrust, Goblet squat, Hack squat, Calf raise",
  Core: "Crunches, Sit-ups, Leg raise, Hanging leg raise, Russian twist, Cable crunch, Ab wheel, Plank*, Side plank*",
  Cardio: "Running*, Treadmill*, Walking*, Cycling*, Rowing machine*, Elliptical*, Stair climber*, Skipping*, Swimming*, Football*, Badminton*, Cricket*",
};
export interface KnownExercise { name: string; group: string; kind: ExerciseKind }
/** With a star: it is done for a time, not a number of times. */
export const EXERCISES: KnownExercise[] = Object.entries(GROUPS).flatMap(([group, names]) =>
  names.split(", ").map((name) => ({ name: name.replace("*", ""), group, kind: name.endsWith("*") ? "time" as const : "reps" as const })));

/** Ready-made ones to begin with. */
export const STARTERS: Omit<Routine, "id">[] = ([
  ["Push", "Bench press 4, Incline dumbbell press 3, Overhead press 3, Lateral raise 3, Tricep pushdown 3"],
  ["Pull", "Deadlift 3, Lat pulldown 3, Seated cable row 3, Face pull 3, Barbell curl 3"],
  ["Legs", "Squat 4, Leg press 3, Romanian deadlift 3, Leg curl 3, Calf raise 4"],
  ["Full body", "Squat 3, Bench press 3, Barbell row 3, Overhead press 3, Plank 3"],
] as const).map(([name, list]) => ({
  name,
  exercises: list.split(", ").map((item) => {
    const exercise = item.slice(0, -2);
    return { name: exercise, kind: EXERCISES.find((e) => e.name === exercise)!.kind, sets: Number(item.at(-1)) };
  }),
}));

export const emptySet = (): WorkoutSet => ({ weight: null, reps: null, seconds: null, km: null });
export const isDone = (set: WorkoutSet) => set.reps !== null || set.seconds !== null;
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const doneSets = (exercise: Exercise) => exercise.sets.filter(isDone);
export const countSets = (workout: Workout) => workout.exercises.reduce((n, e) => n + doneSets(e).length, 0);
/** Everything that was lifted, in kilograms. */
export const volume = (workout: Workout) =>
  workout.exercises.reduce((n, e) => n + e.sets.reduce((m, s) => m + (s.weight ?? 0) * (s.reps ?? 0), 0), 0);

export function durationName(seconds: number) {
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  return minutes ? `${minutes}${rest ? `:${String(rest).padStart(2, "0")}` : ""} min` : `${rest} s`;
}
export function setName(set: WorkoutSet) {
  if (set.seconds !== null) return durationName(set.seconds) + (set.km ? `, ${number(set.km, 2)} km` : "");
  return set.weight ? `${number(set.weight, 2)} × ${set.reps}` : `${set.reps} reps`;
}

/** The sets of the time before, to do as well or better. */
export function lastTime(workouts: Workout[], name: string, current: Pick<Workout, "id" | "day">) {
  for (const workout of workouts) {
    if (workout.id === current.id || workout.day > current.day) continue;
    const found = workout.exercises.find((e) => same(e.name, name) && doneSets(e).length);
    if (found) return { day: workout.day, sets: doneSets(found) };
  }
  return null;
}

/** Whether `a` is better: heavier, or as heavy with more reps. For a time, further or longer. */
export function beats(a: WorkoutSet, b: WorkoutSet) {
  const order = (s: WorkoutSet) => (s.seconds !== null ? [s.km ?? 0, s.seconds] : [s.weight ?? 0, s.reps ?? 0]);
  const [[a1, a2], [b1, b2]] = [order(a), order(b)];
  return a1 !== b1 ? a1 > b1 : a2 > b2;
}
export const bestOf = (sets: WorkoutSet[]) => sets.filter(isDone).reduce<WorkoutSet | null>((best, s) => (!best || beats(s, best) ? s : best), null);
/** The best set before this workout. */
export const bestBefore = (workouts: Workout[], name: string, current: Pick<Workout, "id" | "day">) =>
  bestOf(workouts.filter((w) => w.id !== current.id && w.day <= current.day)
    .flatMap((w) => w.exercises.filter((e) => same(e.name, name)).flatMap((e) => e.sets)));

/** Each time an exercise was done, oldest first, with its best set. */
export function history(workouts: Workout[], name: string) {
  return workouts.flatMap((w) => {
    const best = bestOf(w.exercises.filter((e) => same(e.name, name)).flatMap((e) => e.sets));
    return best ? [{ day: w.day, best }] : [];
  }).reverse();
}
/** What you have done, the most often first. */
export function usedExercises(workouts: Workout[]) {
  const counts = new Map<string, KnownExercise & { times: number }>();
  for (const { exercises } of workouts) {
    for (const e of exercises) {
      if (!doneSets(e).length) continue;
      const key = e.name.toLowerCase();
      const known = counts.get(key) ?? { name: e.name, kind: e.kind, group: EXERCISES.find((k) => same(k.name, e.name))?.group ?? "Your own", times: 0 };
      counts.set(key, { ...known, times: known.times + 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.times - a.times);
}

export interface Best { day: string; name: string; set: WorkoutSet; before: WorkoutSet }
/** Each time you did better than ever before in an exercise, oldest first. The first time isn't one. */
export function recordsOf(workouts: Workout[]) {
  const best = new Map<string, WorkoutSet>();
  const records: Best[] = [];
  for (const { day, exercises } of [...workouts].reverse()) {
    for (const { name, sets } of exercises) {
      const [key, set] = [name.toLowerCase(), bestOf(sets)];
      if (!set) continue;
      const before = best.get(key);
      if (before && beats(set, before)) records.push({ day, name, set, before });
      if (!before || beats(set, before)) best.set(key, set);
    }
  }
  return records;
}

/** How many sets each part of the body got, and how long you did cardio, in seconds. */
export function muscleSets(workouts: Workout[]) {
  const sets = new Map(Object.keys(GROUPS).filter((g) => g !== "Cardio").map((g) => [g, 0]));
  let cardio = 0;
  for (const exercise of workouts.flatMap((w) => w.exercises)) {
    const done = doneSets(exercise);
    const group = EXERCISES.find((k) => same(k.name, exercise.name))?.group ?? (exercise.kind === "time" ? "Cardio" : "Other");
    if (group === "Cardio") cardio += done.reduce((n, s) => n + (s.seconds ?? 0), 0);
    else if (done.length) sets.set(group, (sets.get(group) ?? 0) + done.length);
  }
  return { groups: [...sets].map(([name, count]) => ({ name, sets: count })), cardio };
}

/** Only those in which something was done. */
export const real = (workouts: Workout[]) => workouts.filter(countSets);
export const inWeek = (workouts: Workout[], monday: string) => real(workouts).filter((w) => weekOf(w.day) === monday);

/** From the one whose turn it is: the one you haven't done for the longest time. */
export function byTurn(routines: Routine[], workouts: Workout[]) {
  const last = (r: Routine) => real(workouts).find((w) => same(w.name, r.name))?.day ?? "";
  return [...routines].sort((a, b) => last(a).localeCompare(last(b)));
}
export const startFrom = (routine: Routine | null, day: string): Workout => ({
  id: newId(), day, name: routine?.name ?? "Workout", note: "",
  exercises: routine?.exercises.map(({ name, kind, sets }) => ({ name, kind, sets: Array.from({ length: sets }, emptySet) })) ?? [],
});

/** The exercises of a workout, as a routine has them. */
export const planOf = (workout: Workout): Routine["exercises"] =>
  workout.exercises.map(({ name, kind, sets }) => ({ name, kind, sets: Math.min(Math.max(sets.length, 1), 20) }));
/** The routine a workout belongs to, by its name, and whether it is just like it. */
export function routineOf(workout: Workout, routines: Routine[]) {
  const routine = routines.find((r) => same(r.name, workout.name || "Workout"));
  const text = (plan: Routine["exercises"]) => plan.map((e) => `${e.name}|${e.kind}|${e.sets}`).join("\n");
  return routine && { routine, alike: text(routine.exercises) === text(planOf(workout)) };
}
/** The habit that a workout ticks. The server has the same rule, `GYM`. */
export const gymHabit = (habits: Habit[]) => habits.find((h) => /\b(gym|work ?-?outs?)\b/i.test(h.name));

// Food

export const MEALS: Record<Meal, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snacks", dinner: "Dinner" };
export function mealNow(hour = new Date().getHours()): Meal {
  return hour >= 4 && hour < 11 ? "breakfast" : hour >= 11 && hour < 16 ? "lunch" : hour >= 16 && hour < 19 ? "snack" : "dinner";
}

export const totalOf = (food: Macros[]): { kcal: number; protein: number; carbs: number; fat: number } => ({
  kcal: food.reduce((n, f) => n + f.kcal, 0),
  protein: food.reduce((n, f) => n + (f.protein ?? 0), 0),
  carbs: food.reduce((n, f) => n + (f.carbs ?? 0), 0),
  fat: food.reduce((n, f) => n + (f.fat ?? 0), 0),
});
export const on = <T extends { day: string }>(items: T[], day: string) => items.filter((item) => item.day === day);

const times = (value: number | null, by: number) => (value === null ? null : round(value * by, 1));
/** What `quantity` of it has. */
export const portion = (per: Macros, quantity: number): Macros =>
  ({ kcal: round(per.kcal * quantity), protein: times(per.protein, quantity), carbs: times(per.carbs, quantity), fat: times(per.fat, quantity) });
/** What one of it has, from what all of it has. */
export const perOne = ({ kcal, protein, carbs, fat }: Macros, quantity: number): Macros => {
  const one = (value: number | null) => (value === null ? null : value / quantity);
  return { kcal: kcal / quantity, protein: one(protein), carbs: one(carbs), fat: one(fat) };
};
const COUNTED = /^(piece|katori|bowl|plate|cup|glass|slice|scoop|serving|handful|packet|can|bar)$/;
export const quantityName = ({ quantity, unit }: Pick<Food, "quantity" | "unit">) =>
  !unit ? (quantity === 1 ? "" : `${number(quantity, 2)} ×`) : unit === "g" ? `${number(quantity)} g` : `${number(quantity, 2)} ${quantity > 1 && COUNTED.test(unit) ? `${unit}${unit === "glass" ? "es" : "s"}` : unit}`;

/** What you ate before, the newest first and each once, as you noted it then. */
export function ownFoods(food: Food[]): KnownFood[] {
  const seen = new Map<string, KnownFood>();
  for (const f of food) {
    const key = f.name.toLowerCase();
    if (seen.has(key)) continue;
    const known = FOODS.find((k) => same(k.name, f.name));
    seen.set(key, { name: f.name, unit: f.unit, grams: f.unit === "g" ? 1 : known?.unit === f.unit ? known.grams : null, ...perOne(f, f.quantity) });
  }
  return [...seen.values()];
}

const singular = (word: string) => word.replace(/(?<=\w{3})s$/, "");
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(singular);
/** 3 for the same name, 2 if it begins with it, 1 if all words are in it, and 0 if it is something else. */
function match(query: string, name: string) {
  const [asked, there] = [words(query), words(name)];
  if (!asked.length) return 0;
  if (asked.join(" ") === there.join(" ")) return 3;
  if (there.join(" ").startsWith(asked.join(" "))) return 2;
  return asked.every((w) => there.some((t) => t.startsWith(w))) ? 1 : 0;
}

/** Your own first, then the ones Hisaab knows. */
export function findFoods(query: string, own: KnownFood[], most = 8): KnownFood[] {
  const names = new Set(own.map((f) => f.name.toLowerCase()));
  const all = [
    ...own.map((food) => ({ food, score: match(query, food.name) + 0.5 })),
    ...FOODS.filter((f) => !names.has(f.name.toLowerCase()))
      .map((food) => ({ food, score: Math.max(match(query, food.name), ...food.also.map((a) => match(query, a))) })),
  ];
  return all.filter((f) => f.score >= 1).sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length).slice(0, most).map((f) => f.food);
}
/** Only if it surely is this one, and not just something with the same word in it. */
const exactFood = (name: string, own: KnownFood[]) => {
  const surely = (f: KnownFood & { also?: string[] }) => [f.name, ...(f.also ?? [])].some((n) => match(name, n) === 3);
  return own.find(surely) ?? FOODS.find(surely);
};

const UNITS = "pieces?|pcs?|katoris?|bowls?|plates?|cups?|glass(?:es)?|slices?|scoops?|tbsps?|tsps?|servings?|handfuls?|packets?|cans?|bars?";
const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };
const AMOUNT = new RegExp(`^(?:(\\d+(?:\\.\\d+)?|${Object.keys(NUMBER_WORDS).join("|")})(?=\\s|[a-z])\\s*)?(?:(kg|g|gms?|grams?|ml|l)\\b|(${UNITS})\\b)?\\s*(?:of\\s+)?(.*)$`, "i");

/** Roughly how many ml go in one, to get from one to another. */
const HOLDS: Record<string, number> = { katori: 150, cup: 200, bowl: 250, glass: 250, plate: 350, tbsp: 15, tsp: 5 };

export type ReadFood = Omit<Food, "id" | "day" | "meal" | "kcal"> & { /** Null if Hisaab doesn't know it. */ kcal: number | null };

/** One thing, such as "2 roti", "200g paneer" or "thali 700 kcal". */
function readOne(text: string, own: KnownFood[]): ReadFood | null {
  let rest = text.trim();
  let given: number | null = null;
  rest = rest.replace(/\s(\d{1,5})\s*(?:k?cal(?:ories)?)\b\.?$/i, (_, kcal) => { given = Number(kcal); return ""; }).trim();
  // Something may be called like this as a whole, such as "7up".
  const [, amount, weight, unit, named] = AMOUNT.exec(rest)!;
  const name = named.trim().slice(0, 80);
  if (!name) return null;
  const count = amount ? NUMBER_WORDS[amount.toLowerCase()] ?? Number(amount) : 1;
  if (!count) return null;
  const food = exactFood(name, own);
  const title = food?.name ?? name[0].toUpperCase() + name.slice(1);
  const grams = weight && amount ? count * (/^(kg|l)$/i.test(weight) ? 1000 : 1) : null;
  const asked = unit?.toLowerCase().replace(/^pcs?$/, "piece").replace(/^glasses$/, "glass").replace(/(?<!s)s$/, "") ?? null;
  const none = { protein: null, carbs: null, fat: null };
  // "250 ml milk" is a glass.
  const poured = grams !== null && /^m?l$/i.test(weight) && food?.grams && food.unit !== "g" ? grams / food.grams : null;
  const shown = poured ? { quantity: round(poured * 100) / 100, unit: food!.unit } : grams !== null ? { quantity: grams, unit: "g" } : { quantity: count, unit: asked ?? food?.unit ?? "" };
  if (given !== null) return { name: title, ...shown, ...none, kcal: given };
  if (!food) return { name: title, ...shown, ...none, kcal: null };
  if (grams !== null) return food.grams ? { name: title, ...shown, ...portion(food, grams / food.grams) } : { name: title, ...shown, ...none, kcal: null };
  if (asked && asked !== food.unit) {
    const times = HOLDS[asked] / HOLDS[food.unit];
    // What a packet or a piece of it has isn't known.
    return times ? { name: title, ...shown, ...portion(food, count * times) } : { name: title, ...shown, ...none, kcal: null };
  }
  return { name: title, ...shown, ...portion(food, count) };
}

/** Everything in a line such as "2 roti, 1 katori dal and 200g curd". */
export const readFood = (line: string, own: KnownFood[]) =>
  line.split(/,(?!\d)|\+|\n|\s(?:and|with|&)\s/i).map((part) => readOne(part, own)).filter((f) => f !== null);

/** By day, for the last days. Days without anything are null, as they were hardly spent fasting. */
export function lastDays(food: Food[], count: number, until = today()) {
  const byDay = new Map<string, Food[]>();
  for (const f of food) byDay.set(f.day, [...(byDay.get(f.day) ?? []), f]);
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(until, i - count + 1);
    const eaten = byDay.get(day);
    return { day, total: eaten ? totalOf(eaten) : null };
  });
}

export const latestWeight = (weights: Fitness["weights"]) => {
  const day = Object.keys(weights).sort().at(-1);
  return day ? { day, kg: weights[day] } : null;
};
export const isUsed = (f: Fitness) => !!(f.workouts.length || f.food.length || f.routines.length || Object.keys(f.weights).length);
