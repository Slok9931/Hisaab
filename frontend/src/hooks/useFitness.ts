import { useCallback, useMemo } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { fitness as saved, habits } from "../store/resources";
import type { Fitness, FitnessGoals, Food, Routine, Workout } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 300_000;

const placed = <T extends { id: string }>(items: T[], item: T) =>
  items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [item, ...items];
const newestFirst = (a: { day: string }, b: { day: string }) => b.day.localeCompare(a.day);

/** Workouts, food and body weight, from the store. */
export function useFitness() {
  const dispatch = useAppDispatch();
  const { data: fitness, error } = useAppSelector((state) => state.fitness);
  const refresh = useCallback((fresh: boolean) => void dispatch(saved.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS);

  const actions = useMemo(() => {
    /** Shows `expected` right away while `request` runs. Resolves to whether it was saved. */
    const save = (request: () => Promise<unknown>, expected: (now: Fitness) => Fitness) =>
      dispatch(saved.save(() => undefined, request, expected)).then((done) => !!done);
    /** The server ticks the gym habit for a workout, or takes that back. */
    const thenHabits = async (saving: Promise<boolean>) => {
      const done = await saving;
      if (done) void dispatch(habits.load(undefined, { fresh: true }));
      return done;
    };
    return {
      load: () => void dispatch(saved.load(undefined, { fresh: true })),
      setError: (problem: string | null) => void dispatch(saved.failed(problem)),
      putWorkout: (item: Workout) => thenHabits(save(() => api.fitness.put("workouts", item), (f) => ({ ...f, workouts: placed(f.workouts, item).sort(newestFirst) }))),
      putRoutine: (item: Routine) => save(() => api.fitness.put("routines", item),
        (f) => ({ ...f, routines: f.routines.some((r) => r.id === item.id) ? placed(f.routines, item) : [...f.routines, item] })),
      /** Several at once, as they are often typed in one line. */
      putFood: (items: Food[]) => save(async () => { for (const item of items) await api.fitness.put("food", item); },
        (f) => ({ ...f, food: items.reduce(placed, f.food).sort(newestFirst) })),
      remove: (kind: "workouts" | "routines" | "food", ids: string[]) => (kind === "workouts" ? thenHabits : (done: Promise<boolean>) => done)(save(async () => { for (const id of ids) await api.fitness.remove(kind, id); },
        (f) => ({ ...f, [kind]: (f[kind] as { id: string }[]).filter((i) => !ids.includes(i.id)) }))),
      /** Null takes it back. */
      weigh: (day: string, kg: number | null) => save(() => api.fitness.weigh(day, kg), (f) => {
        const { [day]: _old, ...weights } = f.weights;
        return { ...f, weights: kg === null ? weights : { ...weights, [day]: kg } };
      }),
      setGoals: (goals: FitnessGoals) => save(() => api.fitness.setGoals(goals), (f) => ({ ...f, goals })),
    };
  }, [dispatch]);

  return { fitness, error, ...actions };
}
