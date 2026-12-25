import type { Task, TaskFields } from "./types";

export const PRIORITIES = ["None", "Low", "Medium", "High"];
/** Reminders for a task without a time are counted from this. */
const MORNING = "09:00";

// Days are "2026-12-24" on your own clock, so they compare and sort as text.

const two = (n: number) => String(n).padStart(2, "0");
export const toDay = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const toDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
};
export const today = () => toDay(new Date());
export function addDays(day: string, count: number) {
  const date = toDate(day);
  date.setDate(date.getDate() + count);
  return toDay(date);
}

/** "Today", "Tomorrow", "Sat 26 Dec". */
export function dayName(day: string) {
  const now = today();
  if (day === now) return "Today";
  if (day === addDays(now, 1)) return "Tomorrow";
  if (day === addDays(now, -1)) return "Yesterday";
  const sameYear = day.slice(0, 4) === now.slice(0, 4);
  return toDate(day).toLocaleDateString([], {
    weekday: "short", day: "numeric", month: "short", year: sameYear ? undefined : "numeric",
  });
}

/** The same within a sentence: "today", but "Sat 26 Dec". */
export const dayInSentence = (day: string) => dayName(day).replace(/^(Today|Tomorrow|Yesterday)/, (word) => word.toLowerCase());

export function timeName(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes)
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export const dueName = (task: Pick<Task, "due_date" | "due_time">) =>
  task.due_date && dayName(task.due_date) + (task.due_time ? `, ${timeName(task.due_time)}` : "");

export function isOverdue(task: Task) {
  if (!task.due_date || task.completed_at) return false;
  const now = new Date();
  const day = toDay(now);
  if (task.due_date !== day) return task.due_date < day;
  return !!task.due_time && task.due_time < `${two(now.getHours())}:${two(now.getMinutes())}`;
}

/** Soonest first, then the most important, then the oldest. */
export function byUrgency(a: Task, b: Task) {
  const when = (t: Task) => `${t.due_date ?? "9999"} ${t.due_time ?? "99"}`;
  return when(a).localeCompare(when(b)) || b.priority - a.priority
    || a.created_at.localeCompare(b.created_at);
}

/** The open tasks without the later times of one that is shown already. */
export function withoutLaterTimes(open: Task[]) {
  const now = today();
  const next = new Map<string, Task>();
  for (const task of open) {
    if (!task.series || !task.due_date || task.due_date < now) continue;
    const first = next.get(task.series);
    if (!first || task.due_date < first.due_date!) next.set(task.series, task);
  }
  return open.filter((t) => !t.series || !t.due_date || t.due_date < now || next.get(t.series) === t);
}

// Repeating. Weekdays count from 0 for Monday.

const WORKDAYS = [0, 1, 2, 3, 4];
export const weekdayOf = (day: string) => (toDate(day).getDay() + 6) % 7;
/** 1 January 2024 was a Monday. */
export const weekdayName = (weekday: number, style: "narrow" | "short" | "long" = "short") =>
  new Date(2024, 0, 1 + weekday).toLocaleDateString([], { weekday: style });

/** The first of these weekdays, from `day` on. */
export function firstOn(day: string, weekdays: number[]) {
  for (let i = 0; i < 7; i++) if (weekdays.includes(weekdayOf(addDays(day, i)))) return addDays(day, i);
  return day;
}

/** The weekdays a task repeats on, or an empty list if that isn't by weekday. */
export function repeatDays({ repeat, repeat_days, due_date }: Pick<TaskFields, "repeat" | "repeat_days" | "due_date">) {
  if (repeat === "daily") return [...WORKDAYS, 5, 6];
  if (repeat === "weekdays") return WORKDAYS;
  if (repeat === "weekly") return repeat_days ?? (due_date ? [weekdayOf(due_date)] : []);
  return [];
}

/** The simplest way to repeat on these weekdays. */
export function repeatOn(weekdays: number[]): Pick<TaskFields, "repeat" | "repeat_days"> {
  const days = [...weekdays].sort();
  if (!days.length) return { repeat: "none", repeat_days: null };
  if (days.length === 7) return { repeat: "daily", repeat_days: null };
  if (days.join() === WORKDAYS.join()) return { repeat: "weekdays", repeat_days: null };
  return { repeat: "weekly", repeat_days: days };
}

export function repeatName({ repeat, repeat_days }: Pick<TaskFields, "repeat" | "repeat_days">) {
  if (repeat === "weekly" && repeat_days?.length) {
    return repeat_days.length === 1
      ? `Every ${weekdayName(repeat_days[0], "long")}`
      : repeat_days.map((d) => weekdayName(d)).join(", ");
  }
  return { none: "Never", daily: "Every day", weekdays: "Every weekday", weekly: "Every week",
    monthly: "Every month", yearly: "Every year" }[repeat];
}

export const timesName = (count: number) => (count === 1 ? "This is the last one" : `After ${count} times`);

export const endName = ({ repeat_until, repeat_left }: Pick<TaskFields, "repeat_until" | "repeat_left">) =>
  repeat_until ? dayName(repeat_until) : repeat_left ? timesName(repeat_left) : null;

// Reminders are kept as a moment, and shown as "1 hour before" where that fits.

const MINUTE = 60_000;
const toLocal = (date: Date) => `${toDay(date)}T${two(date.getHours())}:${two(date.getMinutes())}`;
const dueMoment = (day: string, time: string | null) => {
  const date = toDate(day);
  const [hours, minutes] = (time ?? MORNING).split(":").map(Number);
  date.setHours(hours, minutes);
  return date;
};

export const reminderAt = (day: string, time: string | null, minutesBefore: number) =>
  toLocal(new Date(dueMoment(day, time).getTime() - minutesBefore * MINUTE));

/** How long before the task is due, or null if it isn't tied to that. */
export function minutesBefore({ due_date, due_time, remind_local }: Pick<TaskFields, "due_date" | "due_time" | "remind_local">) {
  if (!due_date || !remind_local) return null;
  const minutes = (dueMoment(due_date, due_time).getTime() - new Date(remind_local).getTime()) / MINUTE;
  return reminderChoices(due_time).some(([m]) => m === minutes) ? minutes : null;
}

export const reminderChoices = (time: string | null): [minutes: number, label: string][] =>
  time
    ? [[0, "When it's due"], [10, "10 minutes before"], [30, "30 minutes before"],
       [60, "1 hour before"], [1440, "1 day before"]]
    : [[0, `That day at ${timeName(MORNING)}`], [1440, `The day before at ${timeName(MORNING)}`]];

/** A sensible first suggestion for a reminder that isn't tied to a due date: the next full hour. */
export function nextHour() {
  const date = new Date();
  date.setHours(date.getHours() + 1, 0);
  return toLocal(date);
}

export const reminderName = (local: string) => `${dayName(local.slice(0, 10))}, ${timeName(local.slice(11))}`;

export const blankTask = (preset: Partial<TaskFields>): TaskFields => ({
  title: "", notes: "", section_id: null, steps: [], priority: 0, due_date: null, due_time: null,
  repeat: "none", repeat_days: null, repeat_until: null, repeat_left: null, remind_local: null, ...preset,
});

/** Groups tasks under a day, keeping their order. */
export function groupByDay<T>(tasks: T[], dayOf: (task: T) => string) {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const day = dayOf(task);
    groups.set(day, [...(groups.get(day) ?? []), task]);
  }
  return groups;
}
