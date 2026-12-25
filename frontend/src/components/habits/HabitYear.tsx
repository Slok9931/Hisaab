import { countOn, isDone } from "../../habits";
import { weekOf } from "../../jobs";
import { addDays, dayName, toDate, today } from "../../tasks";
import type { Habit } from "../../types";

/** A square for every day, a column for every week. The newest is on the right, and comes first so that scrolling starts there. */
export function HabitYear({ habit, weeks }: { habit: Habit; weeks: number }) {
  const now = today();
  const start = addDays(weekOf(now), -7 * (weeks - 1));
  const columns = Array.from({ length: weeks }, (_, w) => addDays(start, 7 * w));
  const done = Object.keys(habit.marks).filter((day) => day >= start && isDone(habit, day)).length;
  return (
    <div className="habit-year" role="img" aria-label={`Done on ${done} days in the last ${weeks} weeks`}>
      {columns.map((monday, w) => {
        const month = toDate(monday).getMonth();
        const fresh = w > 0 && w < weeks - 1 && month !== toDate(columns[w - 1]).getMonth();
        return (
          <div key={monday}>
            <small>{fresh && toDate(monday).toLocaleDateString([], { month: "short" })}</small>
            {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
              const share = Math.min(countOn(habit, day) / habit.goal, 1);
              return <i key={day} title={day > now ? undefined : `${dayName(day)}: ${countOn(habit, day)} of ${habit.goal}`}
                className={day > now ? "later" : share === 1 ? "full" : share >= 0.5 ? "half" : share > 0 ? "some" : ""} />;
            })}
          </div>
        );
      }).reverse()}
    </div>
  );
}
