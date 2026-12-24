import { useEffect, useRef } from "react";
import { playReceived } from "../sounds";
import type { Message } from "../types";

/** Older messages were missed while the app was closed or asleep. */
const FRESH_MS = 30_000;

/** Plays a sound for new messages while the chat is on screen. */
export function useSounds(messages: Message[]) {
  const newest = useRef<number | null>(null);

  useEffect(() => {
    if (!messages.length) return;
    const last = newest.current;
    newest.current = Math.max(last ?? 0, messages.at(-1)!.id);
    if (last === null || document.hidden) return;
    const arrived = messages.some((m) =>
      !m.outgoing && m.id > last && Date.now() - Date.parse(m.sent_at) < FRESH_MS);
    if (arrived) playReceived();
  }, [messages]);
}
