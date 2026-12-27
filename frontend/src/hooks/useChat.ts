import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, isAccessLost, MAX_CAPTION } from "../api";
import { withReaction } from "../reactions";
import { playSent } from "../sounds";
import { useAppSelector, useAppStore } from "../store";
import { chatChanged, chatLeft, newestLoaded } from "../store/chat";
import type { ApiError } from "../api";
import type { Message, PendingMessage, Reaction, SendMode, Updates } from "../types";

const RETRY_MS = 3000;
const SETTLE_MS = 300;
const MAX_JUMP_PAGES = 30;
const NOTICE_MS = 8000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isAbort = (cause: unknown) => cause instanceof DOMException && cause.name === "AbortError";

/** The chat. Messages stay in the store when you leave, so coming back shows them at once. */
export function useChat(onAccessLost: (cause: ApiError) => void) {
  const { dispatch, getState } = useAppStore();
  const { messages, hasMore, loaded, info, live } = useAppSelector((state) => state.chat);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  /** Whether what is shown has been looked at again since you came here. */
  const [fresh, setFresh] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const connection = useRef(getState().chat.connection);
  /** Reactions still on their way: what is shown meanwhile, and what Telegram last had. */
  const reacting = useRef(new Map<number, { shown: Reaction[]; saved: Reaction[]; sent: Promise<void> }>());
  const deleted = useRef(new Set<number>());
  const lastRead = useRef("");
  const uploads = useRef(new Map<string, AbortController>());
  const uploadQueue = useRef(Promise.resolve());

  /** False when this belongs to a chat that has been disconnected, or to someone who signed out. */
  const isCurrent = useCallback(
    () => getState().session.status === "signedIn" && getState().chat.connection === connection.current,
    [getState],
  );
  const update = useCallback((change: (messages: Message[]) => Message[]) => {
    if (!isCurrent()) return;
    const messages = change(getState().chat.messages)
      .filter((m) => !deleted.current.has(m.id))
      .map((m) => {
        const reactions = reacting.current.get(m.id)?.shown;
        return reactions ? { ...m, reactions } : m;
      });
    dispatch(chatChanged({ messages }));
  }, [dispatch, getState, isCurrent]);
  const updateMore = useCallback((hasMore: boolean) => {
    if (isCurrent()) dispatch(chatChanged({ hasMore }));
  }, [dispatch, isCurrent]);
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
    if (!isCurrent()) return;
    dispatch(newestLoaded({ page, deleted: deleted.current }));
    if (reacting.current.size) update((all) => all); // The page may be from before you reacted.
    setFresh(true);
  }, [dispatch, isCurrent, update]);

  const markRead = useCallback(() => {
    const { messages } = getState().chat;
    const newest = messages.findLast((m) => !m.outgoing)?.id ?? 0;
    // Reactions count too, so that you aren't notified about one you are looking at.
    const reactions = messages.flatMap((m) =>
      m.reactions.filter((r) => r.count > (r.mine ? 1 : 0)).map((r) => m.id + r.emoji));
    const seen = `${newest} ${reactions.join()}`;
    if (document.hidden || !newest || seen === lastRead.current) return;
    lastRead.current = seen;
    api.read(newest).catch(() => (lastRead.current = ""));
  }, [getState]);

  useEffect(() => {
    const stop = new AbortController();
    const run = async () => {
      let cursor: number | null = null;
      let version: number | null = null;
      let failed = false;
      while (!stop.signal.aborted) {
        try {
          const next: Updates = await api.updates(cursor, stop.signal);
          const { typing, draft, read_up_to } = next;
          if (stop.signal.aborted || !isCurrent()) return;
          dispatch(chatChanged({ live: { typing, draft, read_up_to } }));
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
          setWaiting(false);
        }
      }
    };
    void run();
    api.info().then((info) => { if (isCurrent()) dispatch(chatChanged({ info })); }, () => undefined);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", markRead);
      dispatch(chatLeft());
    };
  }, [refresh, markRead, onAccessLost, dispatch, isCurrent]);

  const loadOlder = useCallback(async () => {
    const oldest = getState().chat.messages[0]?.id;
    if (!oldest) return;
    try {
      const page = await api.history(oldest);
      update((all) => [...page.messages.filter((m) => m.id < (all[0]?.id ?? Infinity)), ...all]);
      updateMore(page.has_more);
    } catch (cause) {
      reportAction(cause);
    }
  }, [getState, update, updateMore, reportAction]);

  /** Loads history back to a message. Resolves to false if it can't be found. */
  const loadUntil = useCallback(
    async (id: number) => {
      const found = () => getState().chat.messages.some((m) => m.id === id);
      try {
        for (let i = 0; i < MAX_JUMP_PAGES && !found() && getState().chat.hasMore; i++) {
          const oldest = getState().chat.messages[0]?.id;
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
    [getState, update, updateMore, reportAction],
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

  /** Shown at once, then sent. Choosing your current reaction again removes it. */
  const react = useCallback(
    (message: Message, emoji: string) => {
      const { id } = message;
      const current = getState().chat.messages.find((m) => m.id === id) ?? message;
      const mine = current.reactions.some((r) => r.mine && r.emoji === emoji);
      const choice = mine ? null : emoji;
      const before = reacting.current.get(id);
      const turn = {
        shown: withReaction(current.reactions, choice),
        saved: before?.saved ?? current.reactions,
        sent: Promise.resolve(),
      };
      reacting.current.set(id, turn);
      update((all) => all);

      // One at a time, so that Telegram ends on the last one you chose.
      turn.sent = (before?.sent ?? Promise.resolve()).then(async () => {
        try {
          const saved = await api.react(id, choice);
          const latest = reacting.current.get(id);
          if (latest !== turn) {
            if (latest) latest.saved = saved.reactions;
            return;
          }
          reacting.current.delete(id);
          replace(saved);
        } catch (cause) {
          const latest = reacting.current.get(id);
          if (latest !== turn) return; // A later choice is still to be sent.
          reacting.current.delete(id);
          update((all) => all.map((m) => (m.id === id ? { ...m, reactions: turn.saved } : m)));
          reportAction(cause);
        }
      });
    },
    [getState, update, replace, reportAction],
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
    messages, pending, hasMore, loading: waiting && !loaded, fresh, error, notice, info, live,
    send, retry, discard, edit, remove, react, press, loadOlder, loadUntil, setNotice,
  };
}
