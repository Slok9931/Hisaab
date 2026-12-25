import { weekOf } from "./jobs";
import { addDays, toDate, today, weekdayOf } from "./tasks";
import type { Review } from "./types";

/** As far back as the server looks. */
export const MOST_WEEKS = 26;
/** After this, the bot isn't going to answer any more. */
const ANSWER_MS = 10 * 60_000;

export const isSunday = () => weekdayOf(today()) === 6;
/** While it is new, and worth seeing whole. */
export const isFresh = () => isSunday() || weekdayOf(today()) === 0;
/** The week to look back on: on Sunday the one that ends, and until then the one before. */
export const latestWeek = () => addDays(weekOf(today()), isSunday() ? 0 : -7);

/** Whether the bot has been asked and hasn't answered yet. */
export const isWaiting = ({ asked_at, noted_at }: Review) =>
  !!asked_at && (!noted_at || Date.parse(noted_at) < Date.parse(asked_at)) && Date.now() - Date.parse(asked_at) < ANSWER_MS;

/** Such as "21 – 27 Dec". */
export function weekName(week: string) {
  const [from, to] = [toDate(week), toDate(addDays(week, 6))];
  const withMonth = (date: Date) => date.toLocaleDateString([], { day: "numeric", month: "short" });
  return `${from.getMonth() === to.getMonth() ? from.getDate() : withMonth(from)} – ${withMonth(to)}`;
}

export const isEmpty = (r: Review) =>
  !(r.spent || r.applied || r.answers.length || r.tasks_done || r.habits.some((h) => h.kept));
