import { weekOf } from "./jobs";
import { addDays, repeatName, repeatOn, today, weekdayName, weekdayOf } from "./tasks";
import type { Habit, HabitFields } from "./types";

/** As far back as the server tells. */
const DAYS_BACK = 3 * 365;
/** For the share of days that worked out. */
const RECENT = 30;
/** Before a weekday can be called good or bad, it has to have come this often. */
const ENOUGH = 3;

export const blankHabit = (preset: Partial<HabitFields> = {}): HabitFields => ({
  name: "", icon: "goal", colour: "green", goal: 1, unit: "", weekdays: null, per_week: null, remind_time: null, ...preset,
});

/** Ideas to start with. */
export const IDEAS: HabitFields[] = [
  { name: "DSA practice", icon: "code", colour: "violet", goal: 2, unit: "problems" },
  { name: "Apply for jobs", icon: "work", colour: "blue", goal: 1, weekdays: [0, 1, 2, 3, 4] },
  { name: "Gym", icon: "sport", colour: "orange", goal: 1, per_week: 4 },
  { name: "Drink water", icon: "water", colour: "aqua", goal: 8, unit: "glasses" },
  { name: "Read", icon: "book", colour: "yellow", goal: 20, unit: "minutes" },
  { name: "Sleep before 12", icon: "sleep", colour: "slate", goal: 1 },
].map(blankHabit);

export const earliestDay = () => addDays(today(), -DAYS_BACK);

export const countOn = (habit: Habit, day: string) => habit.marks[day] ?? 0;
export const isDone = (habit: Habit, day: string) => countOn(habit, day) >= habit.goal;
/** Whether it is meant for this day. */
export const isFor = (habit: Habit, day: string) => !habit.weekdays || habit.weekdays.includes(weekdayOf(day));

const doneInWeek = (habit: Habit, monday: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => isDone(habit, d)).length;
export const doneThisWeek = (habit: Habit) => doneInWeek(habit, weekOf(today()));

/** What to show today: what is meant for today, unless the week's number was reached on other days. */
export const forToday = (habits: Habit[]) => habits.filter((h) =>
  isDone(h, today()) || (isFor(h, today()) && !(h.per_week && doneThisWeek(h) >= h.per_week)));

/** The first day that counts. You may have filled in some from before you added it. */
function firstDay(habit: Habit) {
  const first = Object.keys(habit.marks).reduce((a, b) => (a < b ? a : b), habit.started);
  const limit = earliestDay();
  return first > limit ? first : limit;
}

export interface Streak {
  now: number;
  best: number;
}

/** In days, or in weeks if it is a number of times a week. What is still possible today or this week doesn't end one. */
export function streakOf(habit: Habit): Streak {
  const weekly = !!habit.per_week;
  const last = weekly ? weekOf(today()) : today();
  let now = 0;
  let best = 0;
  for (let at = weekly ? weekOf(firstDay(habit)) : firstDay(habit); at <= last; at = addDays(at, weekly ? 7 : 1)) {
    if (weekly ? doneInWeek(habit, at) >= habit.per_week! : isDone(habit, at)) now++;
    else if (at !== last && (weekly || isFor(habit, at))) now = 0;
    best = Math.max(best, now);
  }
  return { now, best };
}

export const streakName = (habit: Habit, count: number) => `${count} ${habit.per_week ? "week" : "day"}${count === 1 ? "" : "s"}`;

/**
 * The days to mark if it was kept up since this one, until yesterday. What is marked already stays.
 * For a number of times a week, that many of each week before this one.
 */
export function daysSince(habit: Pick<Habit, "goal" | "weekdays" | "per_week" | "marks">, since: string) {
  const marks: Record<string, number> = {};
  const done = (day: string) => (habit.marks[day] ?? 0) >= habit.goal;
  if (habit.per_week) {
    for (let monday = weekOf(since); monday < weekOf(today()); monday = addDays(monday, 7)) {
      const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
      const missing = habit.per_week - week.filter(done).length;
      for (const day of week.filter((d) => d >= since && !done(d)).slice(0, Math.max(missing, 0))) marks[day] = habit.goal;
    }
  } else {
    for (let day = since; day < today(); day = addDays(day, 1)) {
      if ((!habit.weekdays || habit.weekdays.includes(weekdayOf(day))) && !done(day)) marks[day] = habit.goal;
    }
  }
  return marks;
}

/** The share of the last days it was done, out of 100. Null if it is too new. */
export function recentShare(habit: Habit) {
  const now = today();
  const from = [firstDay(habit), addDays(now, 1 - RECENT)].sort()[1];
  let days = 0;
  let done = 0;
  let due = 0;
  for (let day = from; day <= now; day = addDays(day, 1)) {
    const did = isDone(habit, day);
    if (day === now && !did) continue; // It isn't over yet.
    days++;
    if (did) done++;
    if (did || isFor(habit, day)) due++;
  }
  const wanted = habit.per_week ? (days * habit.per_week) / 7 : due;
  return days < ENOUGH || !wanted ? null : Math.min(100, Math.round((100 * done) / wanted));
}

/** The weekdays it works out best and worst, if they differ. */
export function bestAndWorst(habit: Habit) {
  if (habit.per_week) return null;
  const all = Array.from({ length: 7 }, (_, weekday) => ({ weekday, done: 0, of: 0 }));
  for (let day = firstDay(habit); day < today(); day = addDays(day, 1)) {
    if (!isFor(habit, day)) continue;
    const at = all[weekdayOf(day)];
    at.of++;
    if (isDone(habit, day)) at.done++;
  }
  const known = all.filter((d) => d.of >= ENOUGH).sort((a, b) => b.done / b.of - a.done / a.of);
  const [best, worst] = [known[0], known.at(-1)];
  if (!best || !worst || best.done / best.of === worst.done / worst.of) return null;
  return { best: weekdayName(best.weekday, "long"), worst: weekdayName(worst.weekday, "long") };
}

export const whenName = ({ weekdays, per_week }: Pick<HabitFields, "weekdays" | "per_week">) =>
  per_week ? (per_week === 1 ? "Once a week" : `${per_week} times a week`) : weekdays ? repeatName(repeatOn(weekdays)) : "Every day";

export const goalName = ({ goal, unit }: Pick<HabitFields, "goal" | "unit">) =>
  goal === 1 && !unit ? "Once" : `${goal.toLocaleString()} ${unit || "times"}`;

/** Where it stands, such as "1 of 3 problems" or "2 of 4 this week". */
export function progressName(habit: Habit, day: string) {
  const parts = [];
  if (habit.goal > 1) parts.push(`${countOn(habit, day).toLocaleString()} of ${habit.goal.toLocaleString()}${habit.unit ? ` ${habit.unit}` : ""}`);
  if (habit.per_week) parts.push(`${doneThisWeek(habit)} of ${habit.per_week} this week`);
  return parts.join(" · ");
}
