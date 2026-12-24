import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import type { Task, TaskChange, TaskList } from "../types";

const REFRESH_MS = 60_000;

function applied(task: Task, { done, ...fields }: TaskChange): Task {
  const completed_at = done === undefined ? task.completed_at : done ? new Date().toISOString() : null;
  return { ...task, ...fields, completed_at };
}

/** Your tasks. Changes show at once, and are taken back if the server refuses them. */
export function useTasks(onSignedOut: () => void) {
  const [list, setList] = useState<TaskList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(0);
  const asked = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const fresh = await api.tasks.all();
      // Something newer is on its way, or would be overwritten by this.
      if (mine === asked.current && !saving.current) {
        setList(fresh);
        setError(null);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return onSignedOut();
      setError(errorMessage(cause));
    }
  }, [onSignedOut]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(); };
    const told = (event: MessageEvent) => { if (event.data?.tasksChanged) void load(); };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    navigator.serviceWorker?.addEventListener("message", told);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      navigator.serviceWorker?.removeEventListener("message", told);
    };
  }, [load]);

  /** Shows `expected` right away while `request` runs. Resolves to whether it worked. */
  const save = useCallback(
    async (request: () => Promise<unknown>, expected?: (list: TaskList) => TaskList) => {
      if (expected) setList((now) => now && expected(now));
      saving.current++;
      let problem: string | null = null;
      // One at a time, so that they reach the server in the order you made them.
      const mine = queue.current.then(request);
      queue.current = mine.catch(() => undefined);
      try {
        await mine;
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) onSignedOut();
        problem = errorMessage(cause);
      }
      saving.current--;
      await load();
      if (problem) setError(problem);
      return !problem;
    },
    [load, onSignedOut],
  );

  const change = useCallback(
    (id: string, fields: TaskChange) =>
      save(() => api.tasks.change(id, fields), (now) => ({
        ...now, tasks: now.tasks.map((t) => (t.id === id ? applied(t, fields) : t)),
      })),
    [save],
  );
  const remove = useCallback(
    (id: string, later = false) =>
      save(() => api.tasks.remove(id, later), (now) => ({ ...now, tasks: now.tasks.filter((t) => t.id !== id) })),
    [save],
  );
  const add = useCallback((task: TaskChange) => save(() => api.tasks.add(task)), [save]);

  return { list, error, setError, load, save, add, change, remove };
}
