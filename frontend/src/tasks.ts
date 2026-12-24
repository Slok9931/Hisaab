import type { Repeat, Task, TaskFields } from "./types";

export const PRIORITIES = ["None", "Low", "Medium", "High"];
export const REPEATS: Record<Repeat, string> = {
  none: "Never", daily: "Every day", weekdays: "Every weekday", weekly: "Every week",
  monthly: "Every month", yearly: "Every year",
};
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
export function minutesBefore({ due_date, due_time, remind_local }: TaskFields) {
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
  repeat: "none", remind_local: null, ...preset,
});

/** Groups tasks under a day, keeping their order. */
export function groupByDay(tasks: Task[], dayOf: (task: Task) => string) {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const day = dayOf(task);
    groups.set(day, [...(groups.get(day) ?? []), task]);
  }
  return groups;
}
