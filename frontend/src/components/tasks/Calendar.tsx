import { useState } from "react";
import { addDays, dayName, groupByDay, toDate, today, toDay } from "../../tasks";
import type { Task } from "../../types";
import { BackIcon, ForwardIcon } from "../Icons";

const SHOWN = 3;

/** 1 is Monday and 7 is Sunday, as customary where you live. */
function firstWeekday() {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
  } catch {
    return 1;
  }
}

/** A month of tasks. Choosing a day shows its tasks below. */
export function Calendar({ tasks, day, onDay, onOpen }: {
  tasks: Task[];
  day: string;
  onDay: (day: string) => void;
  onOpen: (task: Task) => void;
}) {
  const [month, setMonth] = useState(`${day.slice(0, 7)}-01`);
  const first = toDate(month);
  const offset = (first.getDay() - (firstWeekday() % 7) + 7) % 7;
  const start = addDays(month, -offset);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => addDays(start, i));
  const now = today();

  const byDay = groupByDay(tasks.filter((t) => t.due_date), (t) => t.due_date!);
  const turn = (by: number) => setMonth(toDay(new Date(first.getFullYear(), first.getMonth() + by, 1)));

  return (
    <section className="calendar" aria-label="Calendar">
      <header>
        <h2 aria-live="polite">{first.toLocaleDateString([], { month: "long", year: "numeric" })}</h2>
        <button className="text-button" onClick={() => { setMonth(`${now.slice(0, 7)}-01`); onDay(now); }}>Today</button>
        <button className="icon-button" onClick={() => turn(-1)} aria-label="Previous month"><BackIcon /></button>
        <button className="icon-button" onClick={() => turn(1)} aria-label="Next month"><ForwardIcon /></button>
      </header>
      <div className="calendar-grid">
        {days.slice(0, 7).map((d) => (
          <span key={d} className="weekday" aria-hidden="true">{toDate(d).toLocaleDateString([], { weekday: "short" })}</span>
        ))}
        {days.map((d) => {
          const due = byDay.get(d) ?? [];
          const left = due.filter((t) => !t.completed_at).length;
          const classes = ["day-cell", d.slice(0, 7) !== month.slice(0, 7) && "outside", d === now && "now", d === day && "chosen"];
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
              {due.length > SHOWN && <small>{due.length - SHOWN} more</small>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
