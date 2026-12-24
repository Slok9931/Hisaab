import { useCallback, useEffect, useRef, useState } from "react";
import { playReceived, playSent, setSounds, soundsOn } from "../sounds";
import type { Message } from "../types";

/** Older messages were missed while the app was closed or asleep. */
const FRESH_MS = 30_000;

/** Plays a sound for new messages while the chat is on screen. */
export function useSounds(messages: Message[]) {
  const [on, setOn] = useState(soundsOn);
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

  const toggle = useCallback(() => {
    setSounds(!on);
    setOn(!on);
    if (!on) setTimeout(playSent, 150); // An example, once the sound system has started.
  }, [on]);

  return { on, toggle };
}
