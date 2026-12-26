import { useCallback, useEffect } from "react";
import { api, ApiError } from "../api";
import { during } from "../activity";
import { clearDrafts } from "../drafts";
import { NOTIFICATIONS_KEY, leavePush } from "../push";
import { useAppDispatch, useAppSelector } from "../store";
import { allSaved } from "../store/saver";
import { sessionChanged, signedOut } from "../store/session";

export function useSession() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.session);

  const load = useCallback(async () => {
    dispatch(sessionChanged({ status: "loading" }));
    try {
      dispatch(sessionChanged({ status: "signedIn", user: await api.me() }));
    } catch (error) {
      const unauthorised = error instanceof ApiError && error.status === 401;
      dispatch(unauthorised ? signedOut() : sessionChanged({ status: "offline" }));
    }
  }, [dispatch]);

  useEffect(() => void load(), [load]);

  // The next person here shouldn't see what you were writing.
  useEffect(() => {
    if (session.status !== "signedOut") return;
    sessionStorage.clear();
    clearDrafts();
  }, [session.status]);

  const logout = useCallback(() => during("Signing out", (async () => {
    await dispatch(allSaved());
    localStorage.removeItem(NOTIFICATIONS_KEY);
    // The next person here shouldn't see your messages.
    await api.logout(await leavePush().catch(() => undefined));
    api.clearCache();
    dispatch(signedOut());
  })()), [dispatch]);

  return { session, retry: load, logout };
}
