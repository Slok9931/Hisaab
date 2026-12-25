import { useEffect, useState } from "react";
import { api, isAccessLost, type ApiError } from "../api";
import { useAppStore } from "../store";
import { newestLoaded } from "../store/chat";
import { anyShown } from "../topics";

const RETRY_MS = 5000;
/** Several changes in a row are looked at together. */
const SETTLE_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether the bot has written something you haven't read. Also keeps the chat in the store up to date. Watches only while `active`. */
export function useUnread(active: boolean, onAccessLost: (cause: ApiError) => void) {
  const { dispatch, getState } = useAppStore();
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (!active) return;
    let stop = new AbortController();

    const watch = async ({ signal }: AbortController) => {
      let cursor: number | null = null;
      let version: number | null = null;
      while (!signal.aborted) {
        try {
          const next = await api.updates(cursor, signal);
          cursor = next.cursor;
          if (next.typing) continue; // The message itself follows.
          const { count } = await api.unread();
          if (signal.aborted) return;
          if (next.version !== version) {
            // So that the chat opens with them, at once.
            const { connection } = getState().chat;
            const page = await api.history();
            if (signal.aborted || getState().chat.connection !== connection) return;
            dispatch(newestLoaded({ page }));
            version = next.version;
          }
          setUnread(anyShown(getState().chat.messages, count));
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
  }, [active, onAccessLost, dispatch, getState]);

  return unread;
}
