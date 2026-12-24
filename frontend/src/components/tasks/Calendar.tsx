import { useRef, type TouchEvent } from "react";
import { useMonth } from "../../hooks/useMonth";
import { dayName, groupByDay, toDate, today } from "../../tasks";
import type { Task } from "../../types";
import { BackIcon, ForwardIcon } from "../Icons";

const SHOWN = 3;
const SWIPE_PX = 60;

/** A month of tasks. Choosing a day shows its tasks below. On phones, swipe to change the month. */
export function Calendar({ tasks, day, onDay, onOpen }: {
  tasks: Task[];
  day: string;
  onDay: (day: string) => void;
  onOpen: (task: Task) => void;
}) {
  const month = useMonth(day);
  const finger = useRef<{ x: number; y: number } | null>(null);
  const now = today();
  const byDay = groupByDay(tasks.filter((t) => t.due_date), (t) => t.due_date!);

  const laterByDay = new Map<string, Task[]>();
  for (const task of tasks) {
    for (const d of task.later) laterByDay.set(d, [...(laterByDay.get(d) ?? []), task]);
  }

  const lifted = (event: TouchEvent) => {
    const from = finger.current;
    const { clientX, clientY } = event.changedTouches[0];
    finger.current = null;
    if (!from) return;
    const across = clientX - from.x;
    if (Math.abs(across) > SWIPE_PX && Math.abs(across) > 2 * Math.abs(clientY - from.y)) month.turn(across > 0 ? -1 : 1);
  };

  return (
    <section className="calendar" aria-label="Calendar"
      onTouchStart={(e) => { finger.current = e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={lifted}>
      <header>
        <h2 aria-live="polite">{month.title}</h2>
        <button className="pill" onClick={() => { month.showToday(); onDay(now); }}>Today</button>
        <button className="icon-button" onClick={() => month.turn(-1)} aria-label="Previous month"><BackIcon /></button>
        <button className="icon-button" onClick={() => month.turn(1)} aria-label="Next month"><ForwardIcon /></button>
      </header>
      <div className="calendar-grid">
        {month.weekdays.map((name) => <span key={name} className="weekday" aria-hidden="true">{name}</span>)}
        {month.days.map((d) => {
          const due = byDay.get(d) ?? [];
          const later = laterByDay.get(d) ?? [];
          const left = due.filter((t) => !t.completed_at).length + later.length;
          const classes = ["day-cell", !month.contains(d) && "outside", d === now && "now", d === day && "chosen"];
          return (
            <div key={d} className={classes.filter(Boolean).join(" ")}>
              <button className="day-button" aria-pressed={d === day} onClick={() => onDay(d)}
                aria-label={`${dayName(d)}, ${left === 1 ? "1 open task" : `${left} open tasks`}`}>
                <span>{toDate(d).getDate()}</span>
              </button>
              {due.slice(0, SHOWN).map((t) => (
                <button key={t.id} className={`day-task p${t.priority}${t.completed_at ? " done" : ""}`}
                  onClick={() => onOpen(t)} tabIndex={-1}>{t.title}</button>
              ))}
              {later.slice(0, Math.max(SHOWN - due.length, 0)).map((t) => (
                <button key={t.id} className={`day-task later p${t.priority}`} onClick={() => onOpen(t)} tabIndex={-1}>{t.title}</button>
              ))}
              {due.length + later.length > SHOWN && <small>{due.length + later.length - SHOWN} more</small>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
