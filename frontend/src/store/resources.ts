import { api } from "../api";
import type { Book, Fitness, Habit, Job, NoteSummary, Review, Story, TaskList } from "../types";
import { createResource } from "./resource";
import { unsaved } from "./unsaved";

const replace = <T>(_: T | null, fresh: T) => fresh;

export const tasks = createResource<TaskList>("tasks", api.tasks.all, replace);
export const habits = createResource<Habit[]>("habits", api.habits.all, replace);
export const fitness = createResource<Fitness>("fitness", api.fitness.all, replace);
export const jobs = createResource<Job[]>("jobs", api.jobs.all, replace);
export const stories = createResource<Story[]>("stories", api.news.all, replace);
/** Expenses, by month. A change can also matter for the other months, so those are forgotten then. */
export const books = createResource<Record<string, Book>, Book, string>(
  "books",
  api.expenses.month,
  (now, book, changed) => ({ ...(changed ? {} : now), [book.month]: book }),
);
/** Weeks looked back on, by their Sunday. */
export const reviews = createResource<Record<string, Review>, Review, string>(
  "reviews",
  api.reviews.one,
  (now, review) => ({ ...now, [review.week]: review }),
);
/** The server may have answered before it knew a new one. */
const JUST_MADE_MS = 15_000;
/** All notes, without their text. What isn't saved yet, or was just now, is newer than what the server said. */
export const notes = createResource<NoteSummary[]>("notes", api.notes.all, (now, fresh) => {
  if (!now) return fresh;
  const known = new Map(now.map((n) => [n.id, n]));
  const ids = new Set(fresh.map((n) => n.id));
  return [
    ...now.filter((n) => !ids.has(n.id) && (unsaved.has(n.id) || Date.now() - Date.parse(n.created_at) < JUST_MADE_MS)),
    ...fresh.map((n) => {
      const mine = known.get(n.id);
      return mine && (unsaved.has(n.id) || mine.version > n.version) ? mine : n;
    }),
  ];
});
