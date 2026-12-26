import { useCallback, useEffect, useRef, useState } from "react";
import { during } from "../activity";
import { api, errorMessage, isAccessLost, type ApiError } from "../api";
import { useAppDispatch } from "../store";
import { chatForgotten } from "../store/chat";
import { signedOut } from "../store/session";
import type { TelegramStatus } from "../types";

/** Whether this person has connected Telegram, and the step they are on if not. */
export function useTelegram() {
  const dispatch = useAppDispatch();
  const onSignedOut = useCallback((): void => { dispatch(signedOut()); }, [dispatch]);
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const leaving = useRef(false);

  /** Shows the first step again, for example when Telegram has ended the session. */
  const reconnect = useCallback((reason: string | null) => {
    dispatch(chatForgotten());
    setMessage(reason);
    setStatus({ step: "credentials", code_in_app: false, bot_username: null, bot_name: null });
  }, [dispatch]);

  /** The open chat found that it can't continue. Expected while disconnecting on purpose. */
  const accessLost = useCallback(
    (cause: ApiError) => {
      if (cause.status === 401) onSignedOut();
      else if (!leaving.current) reconnect(cause.message);
    },
    [onSignedOut, reconnect],
  );

  /** Runs a step. Shows what went wrong, and where that leaves you, if it fails. */
  const run = useCallback(
    async (step: () => Promise<TelegramStatus>) => {
      leaving.current = false;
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

  const disconnect = useCallback(async () => {
    leaving.current = true;
    try {
      const { session_ended } = await during("Disconnecting Telegram", api.telegram.disconnect());
      reconnect(
        session_ended
          ? "Telegram is disconnected and your details are deleted."
          : "Your details are deleted, but Telegram couldn't be reached. Remove Hisaab yourself in Telegram > Settings > Devices.",
      );
    } catch (cause) {
      if (isAccessLost(cause) && cause.status === 401) return onSignedOut();
      await load(); // It may have got as far as deleting the details.
      setMessage(errorMessage(cause));
    }
  }, [reconnect, onSignedOut, load]);

  return { status, message, run, load, accessLost, disconnect };
}
