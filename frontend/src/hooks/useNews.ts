import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import type { Story } from "../types";

const REFRESH_MS = 60_000;

/** Runs `check` now, every minute, on coming back, and when a story arrives. Not in the background. */
function useFreshNews(check: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const refresh = () => { if (!document.hidden) check(); };
    // The notification of a new story also tells the open page.
    const told = (event: MessageEvent) => { if (event.data?.newsChanged) check(); };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    navigator.serviceWorker?.addEventListener("message", told);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      navigator.serviceWorker?.removeEventListener("message", told);
    };
  }, [check, active]);
}

/** Whether there are stories you haven't seen. Looks only while `active`. */
export function useUnseenNews(active: boolean) {
  const [unseen, setUnseen] = useState(false);
  const check = useCallback(() => {
    // Only a dot, so a problem isn't worth telling. The page itself does.
    api.news.unseen().then(({ count }) => setUnseen(count > 0), () => undefined);
  }, []);
  useFreshNews(check, active);
  return active && unseen;
}

/** Your bot's stories. Changes show at once, and are taken back if the server refuses them. */
export function useNews(onSignedOut: () => void) {
  const [stories, setStories] = useState<Story[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(0);
  const asked = useRef(0);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const fresh = await api.news.all();
      // Something newer is on its way, or would be overwritten by this.
      if (mine === asked.current && !saving.current) {
        setStories(fresh);
        setError(null);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return onSignedOut();
      setError(errorMessage(cause));
    }
  }, [onSignedOut]);
  const refresh = useCallback(() => void load(), [load]);
  useFreshNews(refresh);

  /** Shows `expected` right away while `request` runs. */
  const save = useCallback(async (request: () => Promise<unknown>, expected?: (stories: Story[]) => Story[]) => {
    if (expected) setStories((now) => now && expected(now));
    saving.current++;
    let problem: string | null = null;
    try {
      await request();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) onSignedOut();
      problem = errorMessage(cause);
    }
    saving.current--;
    await load();
    if (problem) setError(problem);
    return !problem;
  }, [load, onSignedOut]);

  return { stories, error, setError, load, save };
}
