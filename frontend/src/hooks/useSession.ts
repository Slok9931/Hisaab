import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { NOTIFICATIONS_KEY, stopPush } from "../push";
import type { User } from "../types";

type Session =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "signedOut" }
  | { status: "signedIn"; user: User };

export function useSession() {
  const [session, setSession] = useState<Session>({ status: "loading" });

  const load = useCallback(async () => {
    setSession({ status: "loading" });
    try {
      setSession({ status: "signedIn", user: await api.me() });
    } catch (error) {
      const unauthorised = error instanceof ApiError && error.status === 401;
      setSession({ status: unauthorised ? "signedOut" : "offline" });
    }
  }, []);

  useEffect(() => void load(), [load]);

  const expire = useCallback(() => {
    sessionStorage.clear(); // unsent text
    setSession({ status: "signedOut" });
  }, []);
  const logout = useCallback(async () => {
    localStorage.removeItem(NOTIFICATIONS_KEY);
    await stopPush().catch(() => undefined); // The next person here shouldn't see your messages.
    await api.logout();
    expire();
  }, [expire]);

  return { session, retry: load, expire, logout };
}
