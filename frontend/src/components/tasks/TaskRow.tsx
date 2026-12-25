import { useRef } from "react";
import { useMessageGestures } from "../../hooks/useMessageGestures";
import { addDays, dueName, isOverdue, PRIORITIES, reminderName, repeatName, timeName, today } from "../../tasks";
import type { Task, TaskChange, TaskSection } from "../../types";
import {
  BellIcon, CalendarIcon, CheckIcon, EditIcon, FlagIcon, MoreIcon, NextWeekIcon, NotesIcon, RepeatIcon,
  SunIcon, SunriseIcon, TrashIcon, UndoIcon,
} from "../Icons";
import { Popover, usePopover } from "../Popover";
import { CategoryIcon } from "../ui/CategoryIcon";
import { Ring } from "../ui/Ring";

export interface TaskActions {
  open: (task: Task) => void;
  change: (task: Task, fields: TaskChange) => void;
  /** Asks first. Resolves to whether it was removed. */
  remove: (task: Task) => Promise<boolean>;
}

/** A coming day of a repeating task. It becomes a task of its own once its turn is next. */
export function LaterRow({ task, onOpen }: { task: Task; onOpen: (task: Task) => void }) {
  return (
    <li className="task later">
      <div className="stack">
        <span className="check"><RepeatIcon /></span>
        <button className="task-text" onClick={() => onOpen(task)}>
          <strong>{task.title}</strong>
          <span className="task-meta"><span>{task.due_time && `${timeName(task.due_time)} · `}{repeatName(task)}</span></span>
        </button>
      </div>
    </li>
  );
}

/** One task. On phones: swipe right to complete it, or hold for quick changes. */
export function TaskRow({ task, section, active, actions, day }: {
  task: Task;
  /** The day it is listed under, which it then doesn't repeat. */
  day?: string;
  section?: TaskSection;
  active: boolean;
  actions: TaskActions;
}) {
  const row = useRef<HTMLLIElement>(null);
  const menu = usePopover();
  const done = !!task.completed_at;
  const toggle = () => actions.change(task, { done: !done });
  const gestures = useMessageGestures(() => menu.openAt(row.current!), toggle);
  const due = task.due_date && (task.due_date !== day ? dueName(task) : task.due_time && timeName(task.due_time));
  const stepsDone = task.steps.filter((s) => s.done).length;
  const now = today();
  const days = [
    { day: now, label: "Move to today", icon: <SunIcon /> },
    { day: addDays(now, 1), label: "Move to tomorrow", icon: <SunriseIcon /> },
    { day: addDays(now, 7), label: "Move to next week", icon: <NextWeekIcon /> },
  ].filter(({ day }) => !done && day !== task.due_date);
  const then = (act: () => void) => () => { menu.close(); act(); };

  return (
    <>
      <li ref={row} className={`task row${done ? " done" : ""}${active ? " active" : ""}`} data-task={task.id} {...gestures}>
        <span className="swipe-hint" aria-hidden="true">{done ? <UndoIcon /> : <CheckIcon />}</span>
        <div className="stack">
          <button className={`check p${task.priority}`} role="checkbox" aria-checked={done} onClick={toggle}
            aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}>
            <CheckIcon />
          </button>
          <button className="task-text" onClick={() => actions.open(task)}>
            <strong>{task.title}</strong>
            {task.notes && <span className="task-notes"><NotesIcon /><span>{task.notes}</span></span>}
            {(due || task.repeat !== "none" || task.remind_local || task.steps.length > 0 || section) && (
              <span className="task-meta">
                {due && <span className={isOverdue(task) ? "late" : ""}><CalendarIcon />{due}</span>}
                {task.repeat !== "none" && <span title={`Repeats: ${repeatName(task)}`}><RepeatIcon />{due ? <span className="sr-only">Repeats</span> : repeatName(task)}</span>}
                {task.remind_local && !done && (
                  <span title={`Reminder: ${reminderName(task.remind_local)}`}><BellIcon /><span className="sr-only">Has a reminder</span></span>
                )}
                {task.steps.length > 0 && (
                  <span title={`${stepsDone} of ${task.steps.length} steps done`}><Ring done={stepsDone} total={task.steps.length} />{stepsDone}/{task.steps.length}</span>
                )}
                {section && <span><CategoryIcon category={section} />{section.name}</span>}
              </span>
            )}
          </button>
          {task.priority > 0 && !done && (
            <span className={`flag p${task.priority}`} title={`${PRIORITIES[task.priority]} priority`}><FlagIcon /></span>
          )}
          <button className="icon-button task-more" {...menu.trigger} aria-label={`Options for ${task.title}`}><MoreIcon /></button>
        </div>
      </li>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label={task.title} onClose={menu.close}>
          <div className="menu-items plain-menu">
            <span className="menu-title">{task.title}</span>
            <button onClick={then(toggle)}>{done ? <UndoIcon /> : <CheckIcon />} {done ? "Reopen" : "Complete"}</button>
            <button onClick={then(() => actions.open(task))}><EditIcon /> Edit</button>
            {days.map(({ day, label, icon }) => (
              <button key={label} onClick={then(() => actions.change(task, { due_date: day }))}>{icon} {label}</button>
            ))}
            <button className="danger" onClick={then(() => void actions.remove(task))}><TrashIcon /> Delete</button>
          </div>
        </Popover>
      )}
    </>
  );
}
