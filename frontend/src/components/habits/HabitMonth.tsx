import { useMonth } from "../../hooks/useMonth";
import { earliestDay } from "../../habits";
import { toDate, today } from "../../tasks";
import type { Habit } from "../../types";
import { BackIcon, ForwardIcon } from "../Icons";
import { HabitDay, type OnMark } from "./HabitCheck";

/** A month in which every day that has come can be marked. */
export function HabitMonth({ habit, onMark }: { habit: Habit; onMark: OnMark }) {
  const now = today();
  const first = earliestDay();
  const month = useMonth(now);
  return (
    <div className="habit-month">
      <header>
        <button type="button" className="icon-button" disabled={month.days[0] < first} onClick={() => month.turn(-1)} aria-label="Previous month"><BackIcon /></button>
        <strong aria-live="polite">{month.title}</strong>
        <button type="button" className="icon-button" disabled={month.contains(now)} onClick={() => month.turn(1)} aria-label="Next month"><ForwardIcon /></button>
      </header>
      <div>
        {month.weekdays.map((name) => <small key={name} aria-hidden="true">{name.slice(0, 2)}</small>)}
        {month.days.map((day) => (!month.contains(day) ? <i key={day} />
          : day > now || day < first ? <span key={day} className="habit-day ahead"><span>{toDate(day).getDate()}</span></span>
          : <HabitDay key={day} habit={habit} day={day} named={false} onMark={onMark} />))}
      </div>
    </div>
  );
}
