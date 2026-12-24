import { useEffect, useState } from "react";
import { api, isAccessLost, type ApiError } from "../api";

const RETRY_MS = 5000;
/** Several changes in a row are looked at together. */
const SETTLE_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether the bot has written something you haven't read. Watches only while `active`. */
export function useUnread(active: boolean, onAccessLost: (cause: ApiError) => void) {
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (!active) return;
    let stop = new AbortController();

    const watch = async ({ signal }: AbortController) => {
      let cursor: number | null = null;
      while (!signal.aborted) {
        try {
          const next = await api.updates(cursor, signal);
          cursor = next.cursor;
          if (next.typing) continue; // The message itself follows.
          const { count } = await api.unread();
          if (signal.aborted) return;
          setUnread(count > 0);
          await sleep(SETTLE_MS);
        } catch (cause) {
          if (signal.aborted) return;
          if (isAccessLost(cause)) return onAccessLost(cause);
          await sleep(RETRY_MS);
        }
      }
    };
    // Not in the background, where it would keep Telegram busy for nothing.
    const start = () => {
      stop.abort();
      stop = new AbortController();
      if (!document.hidden) void watch(stop);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", start);
      setUnread(false);
    };
  }, [active, onAccessLost]);

  return unread;
}
