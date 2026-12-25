import { progressName, streakName, streakOf, whenName } from "../../habits";
import { addDays, today } from "../../tasks";
import type { Habit } from "../../types";
import { HabitsIcon } from "../Icons";
import { CategoryIcon } from "../ui/CategoryIcon";
import { HabitCheck, HabitDay, type OnMark } from "./HabitCheck";
import { HabitYear } from "./HabitYear";

const Streak = ({ habit }: { habit: Habit }) => {
  const { now } = streakOf(habit);
  return now > 0 && <span className="habit-streak" title={`${streakName(habit, now)} in a row`}><HabitsIcon />{now}<span className="sr-only"> {habit.per_week ? "weeks" : "days"} in a row</span></span>;
};

/** A habit as a line among today's tasks. */
export function HabitRow({ habit, onMark, onOpen }: { habit: Habit; onMark: OnMark; onOpen: () => void }) {
  const progress = progressName(habit, today());
  return (
    <li className={`habit-row c-${habit.colour}`}>
      <HabitCheck habit={habit} onMark={onMark} />
      <button className="habit-name" onClick={onOpen}><strong>{habit.name}</strong>{progress && <small>{progress}</small>}</button>
      <Streak habit={habit} />
    </li>
  );
}

/** A habit with its last week and what came before. */
export function HabitCard({ habit, active, onMark, onOpen }: { habit: Habit; active: boolean; onMark: OnMark; onOpen: () => void }) {
  const now = today();
  return (
    <li className={`habit-card c-${habit.colour}${active ? " active" : ""}`}>
      <header>
        <button className="habit-open" onClick={onOpen}>
          <CategoryIcon category={habit} />
          <span className="habit-name"><strong>{habit.name}</strong><small>{progressName(habit, now) || whenName(habit)}</small></span>
        </button>
        <Streak habit={habit} />
        <HabitCheck habit={habit} onMark={onMark} />
      </header>
      <div className="habit-week">{Array.from({ length: 7 }, (_, i) => addDays(now, i - 6)).map((day) => <HabitDay key={day} habit={habit} day={day} onMark={onMark} />)}</div>
      <HabitYear habit={habit} weeks={26} />
    </li>
  );
}
