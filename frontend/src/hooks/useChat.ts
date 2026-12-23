import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { History, Message, PendingMessage } from "../types";

const POLL_MS = 3000;

/** Folds the newest page into what is on screen, keeping older pages already loaded. */
function mergeLatest(current: Message[], page: History): Message[] {
  const { messages, has_more } = page;
  if (!messages.length) return current;
  const first = messages[0].id;
  const last = messages[messages.length - 1].id;
  const newestShown = current.at(-1)?.id ?? 0;
  // Too much arrived while away: start again rather than leave a silent gap.
  if (has_more && newestShown < first) return messages;
  return [
    ...current.filter((m) => m.id < first),
    ...messages,
    ...current.filter((m) => m.id > last),
  ];
}

export function useChat(onUnauthorized: () => void) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const firstLoad = useRef(true);

  const report = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.status === 401) return onUnauthorized();
      setError(cause instanceof ApiError ? cause.message : "You appear to be offline");
    },
    [onUnauthorized],
  );

  const refresh = useCallback(async () => {
    try {
      const page = await api.history();
      setMessages((current) => mergeLatest(current, page));
      if (firstLoad.current) {
        firstLoad.current = false;
        setHasMore(page.has_more);
      }
      setError(null);
    } catch (cause) {
      report(cause);
    } finally {
      setLoading(false);
    }
  }, [report]);

  useEffect(() => {
    let timer: number;
    let stopped = false;
    const tick = async () => {
      if (!document.hidden) await refresh();
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  const loadOlder = useCallback(async () => {
    const oldest = messages[0]?.id;
    if (!oldest) return;
    try {
      const page = await api.history(oldest);
      setMessages((current) => [...page.messages, ...current]);
      setHasMore(page.has_more);
    } catch (cause) {
      report(cause);
    }
  }, [messages, report]);

  const deliver = useCallback(
    async (key: string, text: string) => {
      try {
        const sent = await api.send(text);
        setMessages((current) =>
          current.some((m) => m.id === sent.id) ? current : [...current, sent],
        );
        setPending((items) => items.filter((p) => p.key !== key));
      } catch (cause) {
        setPending((items) => items.map((p) => (p.key === key ? { ...p, failed: true } : p)));
        report(cause);
      }
    },
    [report],
  );

  const send = useCallback(
    (text: string) => {
      const key = crypto.randomUUID();
      setPending((items) => [...items, { key, text, failed: false }]);
      void deliver(key, text);
    },
    [deliver],
  );

  const retry = useCallback(
    (item: PendingMessage) => {
      setPending((items) => items.map((p) => (p.key === item.key ? { ...p, failed: false } : p)));
      void deliver(item.key, item.text);
    },
    [deliver],
  );

  const discard = useCallback(
    (key: string) => setPending((items) => items.filter((p) => p.key !== key)),
    [],
  );

  const press = useCallback(
    async (id: number, row: number, column: number) => {
      try {
        setNotice((await api.press(id, row, column)).notice);
        await refresh();
      } catch (cause) {
        report(cause);
      }
    },
    [refresh, report],
  );

  const dismissNotice = useCallback(() => setNotice(null), []);

  return {
    messages, pending, hasMore, loading, error, notice,
    send, retry, discard, press, loadOlder, dismissNotice,
  };
}
