import { useState } from "react";
import { during } from "../activity";
import { api, errorMessage } from "../api";
import { leavePush } from "../push";
import { useAppDispatch } from "../store";
import { allSaved } from "../store/saver";
import { unsaved } from "../store/unsaved";

/** Deletes everything about you, on the server and in this browser, and goes to the login page. */
export function useDeleteAccount(onProblem: (message: string) => void) {
  const dispatch = useAppDispatch();
  const [deleting, setDeleting] = useState(false);

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await dispatch(allSaved()); // A note that is saved later would come back.
      const { session_ended } = await during("Deleting everything", api.deleteAccount());
      for (const { timer } of unsaved.values()) clearTimeout(timer); // Nothing is worth asking to stay for.
      unsaved.clear();
      await leavePush().catch(() => undefined); // The server has forgotten this browser already.
      api.clearCache();
      sessionStorage.clear();
      Object.keys(localStorage).filter((key) => key.startsWith("hisaab:") && !key.startsWith("hisaab:theme")).forEach((key) => localStorage.removeItem(key));
      location.replace(`/?deleted=${session_ended ? "all" : "session"}`); // Loads anew, so that nothing stays in memory.
    } catch (cause) {
      setDeleting(false);
      onProblem(`Your account couldn't be deleted. ${errorMessage(cause)}`);
    }
  };

  return { deleting, deleteAccount };
}
