import { useCallback, useEffect, useMemo, useRef } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { reviews } from "../store/resources";
import type { Review } from "../types";
import { isWaiting } from "../review";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;
const WAITING_MS = 5_000;

/** One week looked back on, from the store. */
export function useReview(week: string) {
  const dispatch = useAppDispatch();
  const { data, error } = useAppSelector((state) => state.reviews);
  const review = data?.[week] ?? null;
  const refresh = useCallback((fresh: boolean) => void dispatch(reviews.load(week, { fresh })), [dispatch, week]);
  useRefresh(refresh, review && isWaiting(review) ? WAITING_MS : REFRESH_MS, "reviewChanged");
  const saves = useAppSelector((state) => state.saves);
  const seen = useRef(saves);
  useEffect(() => {
    if (seen.current === saves) return;
    seen.current = saves;
    refresh(true); // A finished task, say, changes the figures.
  }, [refresh, saves]);

  const actions = useMemo(() => {
    const save = (request: () => Promise<unknown>, change: (review: Review) => Review) =>
      void dispatch(reviews.save(() => week, request, (now) => Object.fromEntries(Object.entries(now).map(([key, r]) => [key, change(r)]))));
    return {
      load: () => void dispatch(reviews.load(week, { fresh: true })),
      setError: (problem: string | null) => void dispatch(reviews.failed(problem)),
      setAutomatic: (on: boolean) => save(() => api.reviews.setAutomatic(on), (r) => ({ ...r, automatic: on })),
    };
  }, [dispatch, week]);

  return { review, error, ...actions };
}
