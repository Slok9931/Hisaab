import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, isAccessLost } from "../api";
import type { TelegramStatus } from "../types";

/** Whether this person has connected Telegram, and the step they are on if not. */
export function useTelegram(onSignedOut: () => void) {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /** Shows the first step again, for example when Telegram has ended the session. */
  const reconnect = useCallback((reason: string | null) => {
    setMessage(reason);
    setStatus({ step: "credentials", code_in_app: false, bot_username: null, bot_name: null });
  }, []);

  /** Runs a step. Shows what went wrong, and where that leaves you, if it fails. */
  const run = useCallback(
    async (step: () => Promise<TelegramStatus>) => {
      setMessage(null);
      try {
        setStatus(await step());
      } catch (cause) {
        if (isAccessLost(cause)) {
          return cause.status === 401 ? onSignedOut() : reconnect(cause.message);
        }
        setMessage(errorMessage(cause));
        const next = await api.telegram.status().catch(() => null);
        // Stay on this step to show the message, even if an earlier connection still works.
        if (next) setStatus((current) => (current && next.step === "ready" ? current : next));
      }
    },
    [onSignedOut, reconnect],
  );

  const load = useCallback(() => run(api.telegram.status), [run]);
  useEffect(() => void load(), [load]);

  const changeBot = useCallback(
    () => setStatus((current) => current && { ...current, step: "bot" }),
    [],
  );

  const disconnect = useCallback(async () => {
    try {
      const { session_ended } = await api.telegram.disconnect();
      reconnect(
        session_ended
          ? "Telegram is disconnected and your details are deleted."
          : "Your details are deleted, but Telegram couldn't be reached. Remove Hisaab yourself in Telegram > Settings > Devices.",
      );
    } catch (cause) {
      if (isAccessLost(cause) && cause.status === 401) return onSignedOut();
      setMessage(errorMessage(cause));
    }
  }, [reconnect, onSignedOut]);

  return { status, message, run, load, reconnect, changeBot, disconnect };
}
