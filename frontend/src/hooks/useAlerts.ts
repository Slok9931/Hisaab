import { useCallback, useEffect, useRef, useState } from "react";
import { avatarUrl } from "../api";
import { summary } from "../format";
import type { Bot, Message } from "../types";

const KEY = "hisaab:notifications";
const TITLE = "Hisaab";

const supported = "Notification" in window;
const allowed = () => supported && Notification.permission === "granted";

/** While the page is in the background: counts new messages in the tab, and can notify you. */
export function useAlerts(messages: Message[], bot: Bot, onProblem: (message: string) => void) {
  const [on, setOn] = useState(() => allowed() && localStorage.getItem(KEY) === "on");
  const newest = useRef<number | null>(null);
  const missed = useRef(0);

  useEffect(() => {
    if (!messages.length) return;
    const last = newest.current;
    newest.current = Math.max(last ?? 0, messages.at(-1)!.id);
    if (last === null || !document.hidden) return;

    const arrived = messages.filter((m) => !m.outgoing && m.id > last);
    if (!arrived.length) return;
    missed.current += arrived.length;
    document.title = `(${missed.current}) ${TITLE}`;
    if (!on) return;
    try {
      const alert = new Notification(bot.name, {
        body: summary(arrived.at(-1)!).slice(0, 200),
        icon: avatarUrl(bot),
        tag: bot.username, // a newer message replaces the last alert
      });
      alert.onclick = () => { window.focus(); alert.close(); };
    } catch {
      // Phones only allow notifications from installed apps. The tab still shows the count.
    }
  }, [messages, bot, on]);

  useEffect(() => {
    const seen = () => {
      if (document.hidden) return;
      missed.current = 0;
      document.title = TITLE;
    };
    document.addEventListener("visibilitychange", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      document.title = TITLE;
    };
  }, []);

  const toggle = useCallback(async () => {
    if (on) {
      localStorage.removeItem(KEY);
      return setOn(false);
    }
    if ((await Notification.requestPermission()) !== "granted") {
      return onProblem("Allow notifications for this site in your browser settings first");
    }
    localStorage.setItem(KEY, "on");
    setOn(true);
  }, [on, onProblem]);

  return { supported, on, toggle };
}
