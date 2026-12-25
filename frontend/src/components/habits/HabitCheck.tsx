import { useState } from "react";
import { countOn, isDone } from "../../habits";
import { dayInSentence, dayName, toDate, today, weekdayName, weekdayOf } from "../../tasks";
import type { Habit } from "../../types";
import { CheckIcon, MinusIcon, PlusIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Ring } from "../ui/Ring";

export type OnMark = (day: string, count: number) => void;

/** Up to this goal, pressing adds one. For more, you say how many. */
const ONE_BY_ONE = 12;
const MAX_COUNT = 100_000;

function CountPicker({ habit, day, onSave }: { habit: Habit; day: string; onSave: (count: number) => void }) {
  const [count, setCount] = useState(countOn(habit, day));
  const limited = (n: number) => Math.min(Math.max(n || 0, 0), MAX_COUNT);
  const step = habit.goal > 1000 ? 500 : habit.goal > 100 ? 50 : habit.goal > 30 ? 5 : 1;
  return (
    <div className="picker">
      <span className="menu-title">{habit.name}, {dayInSentence(day)}</span>
      <div className="stepper">
        <button type="button" aria-label="Fewer" disabled={count <= 0} onClick={() => setCount(limited(count - step))}><MinusIcon /></button>
        <input inputMode="numeric" data-focus aria-label={habit.unit || "Times"} value={count || ""} placeholder="0" maxLength={6}
          onChange={(e) => setCount(limited(Number(e.target.value.replace(/\D/g, ""))))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSave(count); } }} />
        <button type="button" aria-label="More" onClick={() => setCount(limited(count + step))}><PlusIcon /></button>
      </div>
      <p className="picker-note">of {habit.goal.toLocaleString()} {habit.unit || "times"}</p>
      <button type="button" className="primary-button" onClick={() => onSave(count)}>Save</button>
      {count < habit.goal && <button type="button" className="count-all" onClick={() => onSave(habit.goal)}><CheckIcon /> All {habit.goal.toLocaleString()} done</button>}
    </div>
  );
}

/** What pressing does: ticks it, adds one, or asks how many. */
function useMarking(habit: Habit, day: string, onMark: OnMark, ask: boolean) {
  const picker = usePopover();
  const count = countOn(habit, day);
  const asks = habit.goal > 1 && (ask || habit.goal > ONE_BY_ONE || count >= habit.goal);
  return {
    count,
    asks,
    press: asks ? picker.trigger : { onClick: () => onMark(day, habit.goal > 1 ? count + 1 : count ? 0 : 1) },
    picker: picker.anchor && (
      <Popover anchor={picker.anchor} label={habit.name} onClose={picker.close}>
        <CountPicker habit={habit} day={day} onSave={(n) => { picker.close(); if (n !== count) onMark(day, n); }} />
      </Popover>
    ),
  };
}

/** Marks a habit for today. */
export function HabitCheck({ habit, onMark }: { habit: Habit; onMark: OnMark }) {
  const day = today();
  const { count, asks, press, picker } = useMarking(habit, day, onMark, false);
  const done = isDone(habit, day);
  const label = habit.goal === 1 ? `${done ? "Not done after all" : "Done"}: ${habit.name}`
    : asks ? `How many: ${habit.name}` : `One more: ${habit.name}`;
  return (
    <>
      <button type="button" className={`habit-check${done ? " done" : ""}`} aria-label={label} title={label} aria-pressed={habit.goal === 1 ? done : undefined} {...press}>
        {done || !count ? (habit.goal > 1 && !done ? <PlusIcon /> : <CheckIcon />) : <><Ring done={count} total={habit.goal} size={40} /><b>{count > 999 ? `${Math.floor(count / 1000)}k` : count}</b></>}
      </button>
      {picker}
    </>
  );
}

/** A day that has come, to look at or to fill in later. */
export function HabitDay({ habit, day, named = true, onMark }: { habit: Habit; day: string; /** With its weekday. */ named?: boolean; onMark: OnMark }) {
  const now = day === today();
  const { count, press, picker } = useMarking(habit, day, onMark, true);
  const done = isDone(habit, day);
  const off = !count && habit.weekdays && !habit.weekdays.includes(weekdayOf(day));
  const state = done ? "done" : count ? `${count} of ${habit.goal}` : off ? "free" : "not done";
  return (
    <>
      <button type="button" className={`habit-day${done ? " done" : count ? " part" : ""}${off ? " off" : ""}${now ? " now" : ""}`} aria-label={`${dayName(day)}: ${state}`} title={`${dayName(day)}: ${state}`} {...press}>
        {named && <small>{weekdayName(weekdayOf(day)).slice(0, 2)}</small>}
        <span>{done ? <CheckIcon /> : count ? count > 999 ? `${Math.floor(count / 1000)}k` : count : toDate(day).getDate()}</span>
      </button>
      {picker}
    </>
  );
}
