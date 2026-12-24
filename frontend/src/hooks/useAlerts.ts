import { useEffect, useRef } from "react";
import { avatarUrl } from "../api";
import { summary } from "../format";
import { clearNotifications } from "../push";
import type { Bot, Message } from "../types";
import { useNotifications } from "./useNotifications";

const TITLE = document.title;

/**
 * While the page is in the background: counts new messages in the tab, and notifies you if the
 * browser has no push service that would do it.
 */
export function useAlerts(messages: Message[], bot: Bot) {
  const { on, push } = useNotifications();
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
    document.title = `(${missed.current}) Hisaab`;
    if (!on || push.current) return; // The server sends it instead.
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
  }, [messages, bot, on, push]);

  useEffect(() => {
    const seen = () => {
      if (document.hidden) return;
      void clearNotifications();
      missed.current = 0;
      document.title = TITLE;
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      document.title = TITLE;
    };
  }, []);
}
