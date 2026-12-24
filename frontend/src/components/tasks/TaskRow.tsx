import { useRef } from "react";
import { useMessageGestures } from "../../hooks/useMessageGestures";
import { addDays, dueName, isOverdue, reminderName, today } from "../../tasks";
import type { Task, TaskChange } from "../../types";
import { BellIcon, CheckIcon, RepeatIcon, TrashIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";

export interface TaskActions {
  open: (task: Task) => void;
  change: (task: Task, fields: TaskChange) => void;
  /** Asks first. Returns whether it was removed. */
  remove: (task: Task) => boolean;
}

/** One task. On phones: swipe right to complete it, or hold for quick changes. */
export function TaskRow({ task, section, active, actions }: {
  task: Task;
  section?: string;
  active: boolean;
  actions: TaskActions;
}) {
  const row = useRef<HTMLLIElement>(null);
  const menu = usePopover();
  const done = !!task.completed_at;
  const toggle = () => actions.change(task, { done: !done });
  const gestures = useMessageGestures(() => menu.openAt(row.current!), toggle);
  const stepsDone = task.steps.filter((s) => s.done).length;
  const move = (day: string) => { menu.close(); actions.change(task, { due_date: day }); };

  return (
    <li ref={row} className={`task row${done ? " done" : ""}${active ? " active" : ""}`} data-task={task.id} {...gestures}>
      <span className="swipe-hint" aria-hidden="true"><CheckIcon /></span>
      <div className="stack">
        <button className={`check p${task.priority}`} role="checkbox" aria-checked={done} onClick={toggle}
          aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}>
          <CheckIcon />
        </button>
        <button className="task-text" onClick={() => actions.open(task)}>
          <strong>{task.title}</strong>
          {(task.due_date || task.remind_local || task.steps.length > 0 || section || task.notes) && (
            <span className="task-meta">
              {task.due_date && <span className={isOverdue(task) ? "late" : ""}>{dueName(task)}</span>}
              {task.repeat !== "none" && <span title="Repeats"><RepeatIcon /><span className="sr-only">Repeats</span></span>}
              {task.remind_local && !done && (
                <span title={`Reminder: ${reminderName(task.remind_local)}`}><BellIcon /><span className="sr-only">Has a reminder</span></span>
              )}
              {task.steps.length > 0 && <span>{stepsDone} of {task.steps.length}</span>}
              {section && <span>{section}</span>}
              {task.notes && <span className="task-notes">{task.notes}</span>}
            </span>
          )}
        </button>
      </div>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label={task.title} onClose={menu.close}>
          <div className="menu-items plain-menu">
            <span>{task.title}</span>
            <button onClick={() => { menu.close(); toggle(); }}>{done ? "Reopen" : "Complete"}</button>
            {!done && <button onClick={() => move(today())}>Move to today</button>}
            {!done && <button onClick={() => move(addDays(today(), 1))}>Move to tomorrow</button>}
            {!done && <button onClick={() => move(addDays(today(), 7))}>Move to next week</button>}
            <button className="danger" onClick={() => { menu.close(); actions.remove(task); }}><TrashIcon /> Delete</button>
          </div>
        </Popover>
      )}
    </li>
  );
}
