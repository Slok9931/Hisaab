import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, isAccessLost, MAX_CAPTION } from "../api";
import { playSent } from "../sounds";
import type { ApiError } from "../api";
import type { BotInfo, History, Message, PendingMessage, SendMode, Updates } from "../types";

const RETRY_MS = 3000;
const SETTLE_MS = 300;
const JUST_SENT_MS = 10_000;
const MAX_JUMP_PAGES = 30;
const NOTICE_MS = 8000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isAbort = (cause: unknown) => cause instanceof DOMException && cause.name === "AbortError";

/** Too much arrived while away: start again rather than leave a silent gap. */
const hasGap = (current: Message[], page: History) =>
  page.has_more && !!page.messages.length && (current.at(-1)?.id ?? 0) < page.messages[0].id;

/** Folds the newest page into what is on screen, keeping older pages already loaded. */
function mergeLatest(current: Message[], page: History): Message[] {
  const { messages } = page;
  if (hasGap(current, page)) return messages;
  const first = messages[0]?.id ?? 0;
  const last = messages.at(-1)?.id ?? 0;
  // A message sent a moment ago may be missing from this page. Anything else newer was deleted.
  const justSent = (m: Message) =>
    m.id > last && m.outgoing && Date.now() - Date.parse(m.sent_at) < JUST_SENT_MS;
  return [...current.filter((m) => m.id < first), ...messages, ...current.filter(justSent)];
}

export function useChat(onAccessLost: (cause: ApiError) => void) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<BotInfo>({ commands: [], reactions: [] });
  const [live, setLive] = useState<Pick<Updates, "typing" | "draft" | "read_up_to">>({
    typing: false, draft: null, read_up_to: 0,
  });

  const current = useRef<Message[]>([]);
  const more = useRef(false);
  const deleted = useRef(new Set<number>());
  const loaded = useRef(false);
  const lastRead = useRef("");
  const uploads = useRef(new Map<string, AbortController>());
  const uploadQueue = useRef(Promise.resolve());

  const update = useCallback((change: (messages: Message[]) => Message[]) => {
    current.current = change(current.current).filter((m) => !deleted.current.has(m.id));
    setMessages(current.current);
  }, []);
  const updateMore = useCallback((value: boolean) => {
    more.current = value;
    setHasMore(value);
  }, []);
  const replace = useCallback(
    (message: Message) => update((all) => all.map((m) => (m.id === message.id ? message : m))),
    [update],
  );

  /** For something you did. Connection trouble is shown separately, by the update loop. */
  const reportAction = useCallback(
    (cause: unknown) => {
      if (isAccessLost(cause)) return onAccessLost(cause);
      setNotice(errorMessage(cause));
    },
    [onAccessLost],
  );

  const refresh = useCallback(async () => {
    const page = await api.history();
    if (!loaded.current || hasGap(current.current, page)) updateMore(page.has_more);
    loaded.current = true;
    update((all) => mergeLatest(all, page));
  }, [update, updateMore]);

  const markRead = useCallback(() => {
    const newest = current.current.findLast((m) => !m.outgoing)?.id ?? 0;
    // Reactions count too, so that you aren't notified about one you are looking at.
    const reactions = current.current.flatMap((m) =>
      m.reactions.filter((r) => r.count > (r.mine ? 1 : 0)).map((r) => m.id + r.emoji));
    const seen = `${newest} ${reactions.join()}`;
    if (document.hidden || !newest || seen === lastRead.current) return;
    lastRead.current = seen;
    api.read(newest).catch(() => (lastRead.current = ""));
  }, []);

  useEffect(() => {
    const stop = new AbortController();
    const run = async () => {
      let cursor: number | null = null;
      let version: number | null = null;
      let failed = false;
      while (!stop.signal.aborted) {
        try {
          const next: Updates = await api.updates(cursor, stop.signal);
          setLive(next);
          // An unchanged cursor means the wait ran out: refresh anyway, in case one was missed.
          const quiet = next.cursor === cursor && !document.hidden;
          if (next.version !== version || quiet || failed) {
            await refresh();
            markRead();
            await sleep(SETTLE_MS);
          }
          ({ cursor, version } = next);
          failed = false;
          setError(null);
        } catch (cause) {
          if (stop.signal.aborted) return;
          if (isAccessLost(cause)) return onAccessLost(cause);
          failed = true;
          setError(errorMessage(cause));
          await sleep(RETRY_MS);
        } finally {
          setLoading(false);
        }
      }
    };
    void run();
    api.info().then(setInfo, () => undefined);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", markRead);
    };
  }, [refresh, markRead, onAccessLost]);

  const loadOlder = useCallback(async () => {
    const oldest = current.current[0]?.id;
    if (!oldest) return;
    try {
      const page = await api.history(oldest);
      update((all) => [...page.messages.filter((m) => m.id < (all[0]?.id ?? Infinity)), ...all]);
      updateMore(page.has_more);
    } catch (cause) {
      reportAction(cause);
    }
  }, [update, updateMore, reportAction]);

  /** Loads history back to a message. Resolves to false if it can't be found. */
  const loadUntil = useCallback(
    async (id: number) => {
      const found = () => current.current.some((m) => m.id === id);
      try {
        for (let i = 0; i < MAX_JUMP_PAGES && !found() && more.current; i++) {
          const oldest = current.current[0]?.id;
          if (!oldest || oldest < id) break;
          const page = await api.history(oldest, 100);
          update((all) => [...page.messages, ...all]);
          updateMore(page.has_more && page.messages.length > 0);
        }
      } catch (cause) {
        reportAction(cause);
        return false;
      }
      if (!found()) setNotice("That message isn't available any more");
      return found();
    },
    [update, updateMore, reportAction],
  );

  // Notices go away by themselves. Trouble with the connection stays until it is over.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const patchPending = useCallback(
    (key: string, patch: Partial<PendingMessage>) =>
      setPending((items) => items.map((p) => (p.key === key ? { ...p, ...patch } : p))),
    [],
  );
  const discard = useCallback((key: string) => {
    uploads.current.get(key)?.abort();
    uploads.current.delete(key);
    setPending((items) => items.filter((p) => p.key !== key));
  }, []);

  const deliver = useCallback(
    (item: PendingMessage) => {
      const finish = async (sending: Promise<Message>) => {
        try {
          const sent = await sending;
          update((all) => (all.some((m) => m.id === sent.id) ? all : [...all, sent]));
          discard(item.key);
          if (!document.hidden) playSent();
        } catch (cause) {
          if (isAbort(cause)) return;
          patchPending(item.key, { failed: true });
          reportAction(cause);
        }
      };
      const { file } = item;
      if (!file) return void finish(api.send(item.text, item.replyTo));

      // One upload at a time keeps files in the order you chose them.
      const abort = new AbortController();
      uploads.current.set(item.key, abort);
      uploadQueue.current = uploadQueue.current.then(() => {
        if (abort.signal.aborted) return;
        const onProgress = (progress: number) => patchPending(item.key, { progress });
        return finish(api.upload({ ...item, file }, onProgress, abort.signal));
      });
    },
    [update, discard, patchPending, reportAction],
  );

  const enqueue = useCallback(
    (item: Omit<PendingMessage, "key" | "failed">) => {
      const full = { ...item, key: crypto.randomUUID(), failed: false };
      setPending((items) => [...items, full]);
      deliver(full);
    },
    [deliver],
  );

  const send = useCallback(
    (text: string, replyTo: number | null = null, files: File[] = [], mode: SendMode = "auto") => {
      const captioned = files.length > 0 && text.length <= MAX_CAPTION;
      if (text && !captioned) enqueue({ text, replyTo });
      files.forEach((file, i) =>
        enqueue({
          text: captioned && i === 0 ? text : "",
          replyTo: i === 0 && (captioned || !text) ? replyTo : null,
          file,
          mode,
          progress: 0,
        }),
      );
    },
    [enqueue],
  );

  const retry = useCallback(
    (item: PendingMessage) => {
      patchPending(item.key, { failed: false, progress: 0 });
      deliver(item);
    },
    [deliver, patchPending],
  );

  const edit = useCallback(
    async (id: number, text: string) => {
      try {
        replace(await api.edit(id, text));
        return true;
      } catch (cause) {
        reportAction(cause);
        return false;
      }
    },
    [replace, reportAction],
  );

  const remove = useCallback(
    async (id: number) => {
      try {
        await api.remove(id);
        deleted.current.add(id);
        update((all) => all);
      } catch (cause) {
        reportAction(cause);
      }
    },
    [update, reportAction],
  );

  /** Choosing your current reaction again removes it. */
  const react = useCallback(
    async (message: Message, emoji: string) => {
      const mine = message.reactions.some((r) => r.mine && r.emoji === emoji);
      try {
        replace(await api.react(message.id, mine ? null : emoji));
      } catch (cause) {
        reportAction(cause);
      }
    },
    [replace, reportAction],
  );

  const press = useCallback(
    async (id: number, row: number, column: number) => {
      try {
        const result = await api.press(id, row, column);
        if (result.notice) setNotice(result.notice);
        await refresh();
      } catch (cause) {
        reportAction(cause);
      }
    },
    [refresh, reportAction],
  );

  return {
    messages, pending, hasMore, loading, error, notice, info, live,
    send, retry, discard, edit, remove, react, press, loadOlder, loadUntil, setNotice,
  };
}
