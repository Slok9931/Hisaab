import { useCallback, useMemo, useState } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector, useAppStore } from "../store";
import { stories as saved } from "../store/resources";
import type { Story } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;

/** Whether there are stories you haven't seen. Looks only while `active`. */
export function useUnseenNews(active: boolean) {
  const { dispatch, getState } = useAppStore();
  const [unseen, setUnseen] = useState(false);
  const check = useCallback(() => {
    if (!active) return;
    // Only a dot, so a problem isn't worth telling. The page itself does.
    api.news.unseen().then(({ count }) => {
      setUnseen(count > 0);
      const { data } = getState().stories;
      const known = data?.filter((s) => !s.seen_at).length;
      // So that a new story is already there when you open the page.
      if (data && known !== count) void dispatch(saved.load(undefined, { quiet: true }));
    }, () => undefined);
  }, [active, dispatch, getState]);
  useRefresh(check, REFRESH_MS, "newsChanged");
  return active && unseen;
}

/** Your bot's stories, from the store. */
export function useNews() {
  const dispatch = useAppDispatch();
  const { data: stories, error } = useAppSelector((state) => state.stories);
  const refresh = useCallback((fresh: boolean) => void dispatch(saved.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS, "newsChanged");

  const actions = useMemo(() => ({
    load: () => void dispatch(saved.load(undefined, { fresh: true })),
    setError: (problem: string | null) => void dispatch(saved.failed(problem)),
    /** Shows `expected` right away while `request` runs. Resolves to whether it worked. */
    save: async (request: () => Promise<unknown>, expected?: (stories: Story[]) => Story[]) =>
      !!(await dispatch(saved.save(() => undefined, request, expected))),
  }), [dispatch]);

  return { stories, error, ...actions };
}
