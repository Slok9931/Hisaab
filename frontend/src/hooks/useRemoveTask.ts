import { useCallback } from "react";
import { useConfirm } from "../components/ui/Confirm";
import type { Task } from "../types";

/** Asks before a task is removed. Resolves to whether it is. */
export function useRemoveTask(remove: (id: string, later: boolean) => Promise<boolean>) {
  const confirm = useConfirm();
  return useCallback(async (task: Task) => {
    const goesOn = task.repeat !== "none" && !task.completed_at;
    const answer = await confirm(goesOn
      ? { title: "Delete this repeating task?", text: `“${task.title}” will be gone for good.`, action: "Only this one", more: "This and all later ones" }
      : { title: "Delete this task?", text: `“${task.title}” will be gone for good.`, action: "Delete" });
    if (!answer) return false;
    void remove(task.id, answer === "more");
    return true;
  }, [confirm, remove]);
}
