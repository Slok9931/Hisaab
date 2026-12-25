import { useCallback, useMemo } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { jobs as saved } from "../store/resources";
import type { Job, JobFields } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;

/** Your applications, from the store. */
export function useJobs() {
  const dispatch = useAppDispatch();
  const { data: jobs, error } = useAppSelector((state) => state.jobs);
  const refresh = useCallback((fresh: boolean) => void dispatch(saved.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS);

  const actions = useMemo(() => {
    /** Shows `expected` right away while `request` runs. Resolves to its result, or null if it failed. */
    const save = <T>(request: () => Promise<T>, expected?: (jobs: Job[]) => Job[]) =>
      dispatch(saved.save(() => undefined, request, expected));
    return {
      save,
      load: () => void dispatch(saved.load(undefined, { fresh: true })),
      setError: (problem: string | null) => void dispatch(saved.failed(problem)),
      change: (id: string, fields: Partial<JobFields>) =>
        save(() => api.jobs.change(id, fields), (now) => now.map((j) => (j.id === id ? { ...j, ...fields } : j))),
      remove: (id: string) => save(() => api.jobs.remove(id), (now) => now.filter((j) => j.id !== id)),
    };
  }, [dispatch]);

  return { jobs, error, ...actions };
}
