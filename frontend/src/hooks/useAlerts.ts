import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, avatarUrl } from "../api";
import { isTouch } from "../device";
import { summary } from "../format";
import {
  clearNotifications, NOTIFICATIONS_KEY as KEY, pushSupported, startPush, stopPush,
} from "../push";
import type { Bot, Message } from "../types";

const TITLE = "Hisaab";

const supported = "Notification" in window;
const allowed = () => supported && Notification.permission === "granted";

/** iPhones only offer notifications to a site on the home screen. */
export const needsInstall =
  !supported && /iPhone|iPad/.test(navigator.userAgent) && !("standalone" in navigator && navigator.standalone);

/**
 * While the page is in the background: counts new messages in the tab, and can notify you.
 * Where the browser has no push service, that only works while the page is open.
 */
export function useAlerts(messages: Message[], bot: Bot, onProblem: (message: string) => void) {
  const [on, setOn] = useState(() => allowed() && localStorage.getItem(KEY) === "on");
  const [busy, setBusy] = useState(false);
  const push = useRef(false);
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
  }, [messages, bot, on]);

  // Runs on every visit, in case the browser or the server has dropped the registration.
  useEffect(() => {
    if (!on || !pushSupported) return;
    startPush().then(() => (push.current = true), () => undefined);
  }, [on]);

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

  const toggle = useCallback(async () => {
    setBusy(true);
    try {
      if (on) {
        localStorage.removeItem(KEY);
        setOn(false);
        push.current = false;
        return await stopPush();
      }
      if ((await Notification.requestPermission()) !== "granted") {
        return onProblem("Allow notifications for this site in your browser settings first");
      }
      push.current = pushSupported && (await startPush().then(() => true, () => false));
      if (!push.current && isTouch()) {
        return onProblem("This browser couldn't turn on notifications. Try Chrome or Safari");
      }
      localStorage.setItem(KEY, "on");
      setOn(true);
      if (push.current) await api.push.test();
      else onProblem("Notifications will only arrive while Hisaab is open in this browser");
    } catch (cause) {
      if (cause instanceof ApiError) onProblem(cause.message);
    } finally {
      setBusy(false);
    }
  }, [on, onProblem]);

  return { supported, on, busy, toggle };
}
