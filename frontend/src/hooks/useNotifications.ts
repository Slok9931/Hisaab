import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { during } from "../activity";
import { api, ApiError } from "../api";
import { isTouch } from "../device";
import { NOTIFICATIONS_KEY as KEY, pushSupported, startPush, stopPush } from "../push";

const supported = "Notification" in window;
const allowed = () => supported && Notification.permission === "granted";

/** iPhones only offer notifications to a site on the home screen. */
export const needsInstall =
  !supported && /iPhone|iPad/.test(navigator.userAgent) && !("standalone" in navigator && navigator.standalone);

/** The notifications switch. One for the whole app, for messages and for task reminders. */
export function useNotificationSwitch() {
  const [on, setOn] = useState(() => allowed() && localStorage.getItem(KEY) === "on");
  const [busy, setBusy] = useState(false);
  /** Whether the server sends them, so that they also arrive while Hisaab is closed. */
  const push = useRef(false);

  // Runs on every visit, in case the browser or the server has dropped the registration.
  useEffect(() => {
    if (!on || !pushSupported) return;
    startPush().then(() => (push.current = true), () => undefined);
  }, [on]);

  /** Resolves to a sentence for the person if there is something they should know. */
  const toggle = useCallback((): Promise<string | null> => during(on ? "Turning notifications off" : "Turning notifications on", (async () => {
    setBusy(true);
    try {
      if (on) {
        localStorage.removeItem(KEY);
        setOn(false);
        push.current = false;
        await stopPush();
        return null;
      }
      if ((await Notification.requestPermission()) !== "granted") {
        return "Allow notifications for this site in your browser settings first";
      }
      push.current = pushSupported && (await startPush().then(() => true, () => false));
      if (!push.current && isTouch()) {
        return "This browser couldn't turn on notifications. Try Chrome or Safari";
      }
      localStorage.setItem(KEY, "on");
      setOn(true);
      if (!push.current) return "Notifications will only arrive while Hisaab is open in this browser";
      await api.push.test();
      return null;
    } catch (cause) {
      return cause instanceof ApiError ? cause.message : null;
    } finally {
      setBusy(false);
    }
  })()), [on]);

  return { supported, on, busy, push, toggle };
}

export const NotificationsContext = createContext<ReturnType<typeof useNotificationSwitch>>(null!);
export const useNotifications = () => useContext(NotificationsContext);
