import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import type { Job, JobFields } from "../types";

const REFRESH_MS = 60_000;

/** Your applications. Changes show at once, and are taken back if the server refuses them. */
export function useJobs(onSignedOut: () => void) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(0);
  const asked = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const fresh = await api.jobs.all();
      // Something newer is on its way, or would be overwritten by this.
      if (mine === asked.current && !saving.current) {
        setJobs(fresh);
        setError(null);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return onSignedOut();
      setError(errorMessage(cause));
    }
  }, [onSignedOut]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(); };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  /** Shows `expected` right away while `request` runs. Resolves to its result, or null if it failed. */
  const save = useCallback(
    async <T>(request: () => Promise<T>, expected?: (jobs: Job[]) => Job[]) => {
      if (expected) setJobs((now) => now && expected(now));
      saving.current++;
      let problem: string | null = null;
      let done: { result: T } | null = null;
      // One at a time, so that they reach the server in the order you made them.
      const mine = queue.current.then(request);
      queue.current = mine.catch(() => undefined);
      try {
        done = { result: await mine };
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) onSignedOut();
        problem = errorMessage(cause);
      }
      saving.current--;
      await load();
      if (problem) setError(problem);
      return done;
    },
    [load, onSignedOut],
  );

  const change = useCallback(
    (id: string, fields: Partial<JobFields>) =>
      save(() => api.jobs.change(id, fields), (now) => now.map((j) => (j.id === id ? { ...j, ...fields } : j))),
    [save],
  );
  const remove = useCallback(
    (id: string) => save(() => api.jobs.remove(id), (now) => now.filter((j) => j.id !== id)),
    [save],
  );
  return { jobs, error, setError, load, save, change, remove };
}
