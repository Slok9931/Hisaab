import { api } from "../api";
import type { Book, Job, Story, TaskList } from "../types";
import { createResource } from "./resource";

const replace = <T>(_: T | null, fresh: T) => fresh;

export const tasks = createResource<TaskList>("tasks", api.tasks.all, replace);
export const jobs = createResource<Job[]>("jobs", api.jobs.all, replace);
export const stories = createResource<Story[]>("stories", api.news.all, replace);
/** Expenses, by month. A change can also matter for the other months, so those are forgotten then. */
export const books = createResource<Record<string, Book>, Book, string>(
  "books",
  api.expenses.month,
  (now, book, changed) => ({ ...(changed ? {} : now), [book.month]: book }),
);
