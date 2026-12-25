import { useCallback, useMemo } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { habits as saved } from "../store/resources";
import type { Habit, HabitFields } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;

/** Your habits, from the store. */
export function useHabits() {
  const dispatch = useAppDispatch();
  const { data: habits, error } = useAppSelector((state) => state.habits);
  const refresh = useCallback((fresh: boolean) => void dispatch(saved.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS);

  const actions = useMemo(() => {
    /** Shows `expected` right away while `request` runs. */
    const save = (request: () => Promise<unknown>, expected?: (habits: Habit[]) => Habit[]) =>
      void dispatch(saved.save(() => undefined, request, expected));
    const changed = (id: string, change: (habit: Habit) => Habit) => (now: Habit[]) => now.map((h) => (h.id === id ? change(h) : h));
    return {
      load: () => void dispatch(saved.load(undefined, { fresh: true })),
      setError: (problem: string | null) => void dispatch(saved.failed(problem)),
      add: (habit: HabitFields) => save(() => api.habits.add(habit)),
      change: (id: string, fields: Partial<HabitFields>) => save(() => api.habits.change(id, fields), changed(id, (h) => ({ ...h, ...fields }))),
      mark: (id: string, day: string, count: number) => save(() => api.habits.mark(id, day, count), changed(id, (h) => {
        const { [day]: _old, ...others } = h.marks;
        return { ...h, marks: count ? { ...others, [day]: count } : others };
      })),
      remove: (id: string) => save(() => api.habits.remove(id), (now) => now.filter((h) => h.id !== id)),
    };
  }, [dispatch]);

  return { habits, error, ...actions };
}
