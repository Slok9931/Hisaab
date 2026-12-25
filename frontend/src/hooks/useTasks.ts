import { useCallback, useMemo } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { tasks } from "../store/resources";
import type { Task, TaskChange, TaskList } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;

function applied(task: Task, { done, ...fields }: TaskChange): Task {
  const completed_at = done === undefined ? task.completed_at : done ? new Date().toISOString() : null;
  return { ...task, ...fields, completed_at };
}

/** Your tasks, from the store. */
export function useTasks() {
  const dispatch = useAppDispatch();
  const { data: list, error } = useAppSelector((state) => state.tasks);
  const refresh = useCallback((fresh: boolean) => void dispatch(tasks.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS, "tasksChanged");

  const actions = useMemo(() => {
    /** Shows `expected` right away while `request` runs. Resolves to whether it worked. */
    const save = async (request: () => Promise<unknown>, expected?: (list: TaskList) => TaskList) =>
      !!(await dispatch(tasks.save(() => undefined, request, expected)));
    return {
      save,
      load: () => void dispatch(tasks.load(undefined, { fresh: true })),
      setError: (problem: string | null) => void dispatch(tasks.failed(problem)),
      add: (task: TaskChange) => save(() => api.tasks.add(task)),
      change: (id: string, fields: TaskChange) =>
        save(() => api.tasks.change(id, fields), (now) => ({
          ...now, tasks: now.tasks.map((t) => (t.id === id ? applied(t, fields) : t)),
        })),
      remove: (id: string, later = false) =>
        save(() => api.tasks.remove(id, later), (now) => ({ ...now, tasks: now.tasks.filter((t) => t.id !== id) })),
    };
  }, [dispatch]);

  return { list, error, ...actions };
}
