import { useState, type ReactNode } from "react";
import {
  addDays, dayName, firstOn, minutesBefore, nextHour, reminderAt, reminderChoices, repeatDays, repeatName, repeatOn,
  timeName, timesName, toDate, today, weekdayName, weekdayOf,
} from "../../tasks";
import type { Repeat, TaskFields } from "../../types";
import {
  BackIcon, BellIcon, BellOffIcon, CalendarIcon, ClockIcon, CloseIcon, ForwardIcon, MinusIcon, MoonIcon, NextWeekIcon, NoDateIcon, PlusIcon,
  RepeatIcon, SunIcon,
  SunriseIcon, SunsetIcon, TasksIcon,
} from "../Icons";
import { useMonth } from "../../hooks/useMonth";
import { Popover, usePopover } from "../Popover";
import { DayPicker } from "../ui/DayPicker";
import { Options } from "../ui/Options";
import { TimeWheels } from "../ui/TimeWheels";

/** A line in the editor that opens its own picker. */
export function Property({ icon, label, value, empty = "None", tone = "", onClear, children }: {
  icon: ReactNode;
  label: string;
  /** Null when it isn't set. */
  value: string | null;
  empty?: string;
  tone?: string;
  onClear?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const picker = usePopover();
  return (
    <div className={`property ${value ? "set" : ""} ${tone}`}>
      <button type="button" className="property-open" {...picker.trigger}>
        <span className="property-icon">{icon}</span>
        <span>{label}</span>
        <span className="property-value">{value ?? empty}</span>
        {!(value && onClear) && <ForwardIcon />}
      </button>
      {value && onClear && (
        <button type="button" className="property-clear" onClick={onClear} aria-label={`Remove ${label.toLowerCase()}`}><CloseIcon /></button>
      )}
      {picker.anchor && (
        <Popover anchor={picker.anchor} label={label} onClose={picker.close}>
          <div className="picker">{children(picker.close)}</div>
        </Popover>
      )}
    </div>
  );
}

const weekday = (day: string) => toDate(day).toLocaleDateString([], { weekday: "short", day: "numeric" });

export function DuePicker({ value, onPick }: { value: string | null; onPick: (day: string | null) => void }) {
  const now = today();
  const quick = [
    { value: now, label: "Today", icon: <SunIcon /> },
    { value: addDays(now, 1), label: "Tomorrow", icon: <SunriseIcon /> },
    { value: addDays(now, 7), label: "Next week", icon: <NextWeekIcon /> },
  ].map((o) => ({ ...o, hint: weekday(o.value) }));
  return (
    <>
      <Options<string | null> label="Due date" value={value} onPick={onPick}
        options={[...quick, { value: null, label: "No date", icon: <NoDateIcon /> }]} />
      <DayPicker value={value} onPick={onPick} />
    </>
  );
}

const TIMES = [
  { time: "09:00", label: "Morning", icon: <SunriseIcon /> },
  { time: "13:00", label: "Afternoon", icon: <SunIcon /> },
  { time: "18:00", label: "Evening", icon: <SunsetIcon /> },
  { time: "21:00", label: "Night", icon: <MoonIcon /> },
];

export function TimePicker({ value, onPick }: { value: string | null; onPick: (time: string) => void }) {
  const [time, setTime] = useState(value ?? nextHour().slice(11));
  return (
    <>
      <div className="time-cards">
        {TIMES.map((t) => (
          <button key={t.time} type="button" aria-pressed={value === t.time} onClick={() => onPick(t.time)}>
            {t.icon}<span>{t.label}</span><small>{timeName(t.time)}</small>
          </button>
        ))}
      </div>
      <TimeWheels value={time} onChange={setTime} />
      <button type="button" className="primary-button" onClick={() => onPick(time)}>Set {timeName(time)}</button>
    </>
  );
}

const PRESETS: Repeat[] = ["none", "daily", "weekdays", "weekly", "monthly", "yearly"];
type Rule = Pick<TaskFields, "repeat" | "repeat_days">;

export function RepeatPicker({ form, onChange, onClose }: {
  form: TaskFields;
  /** With the due date, which moves to the first of the chosen weekdays. */
  onChange: (rule: Rule, due: string) => void;
  onClose: () => void;
}) {
  const [start] = useState(form.due_date!);
  const chosen = repeatDays(form);
  const first = weekdayOf(useMonth(start).days[0]);
  const hints: Partial<Record<Repeat, string>> = {
    weekly: weekdayName(weekdayOf(start)),
    monthly: `on the ${ordinal(toDate(start).getDate())}`,
    yearly: toDate(start).toLocaleDateString([], { day: "numeric", month: "short" }),
  };

  const toggle = (weekday: number) => {
    const days = chosen.includes(weekday) ? chosen.filter((d) => d !== weekday) : [...chosen, weekday];
    onChange(repeatOn(days), days.length ? firstOn(start, days) : start);
  };
  return (
    <>
      <Options<Repeat | "days"> label="Repeat" value={form.repeat_days ? "days" : form.repeat}
        onPick={(repeat) => { onChange({ repeat: repeat as Repeat, repeat_days: null }, start); onClose(); }}
        options={PRESETS.map((value) => ({ value, label: repeatName({ repeat: value, repeat_days: null }), hint: hints[value] }))} />
      <div className="weekdays" role="group" aria-label="Certain days">
        <span>Certain days</span>
        {Array.from({ length: 7 }, (_, i) => (first + i) % 7).map((d) => (
          <button key={d} type="button" aria-pressed={chosen.includes(d)} aria-label={weekdayName(d, "long")} onClick={() => toggle(d)}>
            {weekdayName(d).slice(0, 2)}
          </button>
        ))}
      </div>
      <button type="button" className="primary-button" onClick={onClose}>Done</button>
    </>
  );
}

const ordinal = (n: number) =>
  `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const MAX_TIMES = 999;
type End = Pick<TaskFields, "repeat_until" | "repeat_left">;

export function EndPicker({ form, onPick }: { form: TaskFields; onPick: (end: End) => void }) {
  const [choice, setChoice] = useState<"never" | "day" | "times">(form.repeat_until ? "day" : form.repeat_left ? "times" : "never");
  const [times, setTimes] = useState(form.repeat_left ?? 10);
  const limited = (n: number) => Math.min(Math.max(Math.round(n) || 1, 1), MAX_TIMES);
  return (
    <>
      <Options label="Ends" value={choice}
        onPick={(end) => { setChoice(end); if (end === "never") onPick({ repeat_until: null, repeat_left: null }); }}
        options={[
          { value: "never" as const, label: "Never", icon: <RepeatIcon /> },
          { value: "day" as const, label: "On a day", icon: <CalendarIcon /> },
          { value: "times" as const, label: "After a number of times", icon: <TasksIcon /> },
        ]} />
      {choice === "day" && (
        <>
          <DayPicker value={form.repeat_until} min={form.due_date!} onPick={(day) => onPick({ repeat_until: day, repeat_left: null })} />
          <p className="picker-note">The last one is on or before this day{form.repeat_until ? `, ${dayName(form.repeat_until).replace(/^T/, "t")}` : ""}.</p>
        </>
      )}
      {choice === "times" && (
        <>
          <div className="stepper">
            <button type="button" aria-label="Fewer" disabled={times <= 1} onClick={() => setTimes(limited(times - 1))}><MinusIcon /></button>
            <input inputMode="numeric" aria-label="Number of times" value={times || ""} maxLength={3}
              onChange={(e) => setTimes(Number(e.target.value.replace(/\D/g, "")))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onPick({ repeat_until: null, repeat_left: limited(times) }); } }} />
            <button type="button" aria-label="More" disabled={times >= MAX_TIMES} onClick={() => setTimes(limited(times + 1))}><PlusIcon /></button>
          </div>
          <p className="picker-note">This one counts as the first.</p>
          <button type="button" className="primary-button" onClick={() => onPick({ repeat_until: null, repeat_left: limited(times) })}>{limited(times) === 1 ? timesName(1) : `End after ${limited(times)} times`}</button>
        </>
      )}
    </>
  );
}

export function ReminderPicker({ form, onPick }: { form: TaskFields; onPick: (moment: string | null) => void }) {
  const before = minutesBefore(form);
  const custom = !!form.remind_local && before === null;
  // Without a due date there is nothing else to choose from.
  const [choosing, setChoosing] = useState(custom || !form.due_date);
  const [moment, setMoment] = useState(form.remind_local ?? nextHour());

  if (choosing) {
    const [day, time] = moment.split("T");
    return (
      <>
        {form.due_date && (
          <button type="button" className="picker-back" onClick={() => setChoosing(false)}><BackIcon /> Other choices</button>
        )}
        <DayPicker value={day} onPick={(d) => setMoment(`${d}T${time}`)} />
        <TimeWheels value={time} onChange={(t) => setMoment(`${day}T${t}`)} />
        <button type="button" className="primary-button" onClick={() => onPick(moment)}>Set reminder</button>
      </>
    );
  }
  return (
    <Options<number | "none" | "custom"> label="Reminder" value={custom ? "custom" : (before ?? "none")}
      onPick={(choice) => {
        if (choice === "custom") setChoosing(true);
        else onPick(choice === "none" ? null : reminderAt(form.due_date!, form.due_time, choice));
      }}
      options={[
        { value: "none", label: "No reminder", icon: <BellOffIcon /> },
        ...reminderChoices(form.due_time).map(([value, label]) => ({ value, label, icon: <BellIcon /> })),
        { value: "custom", label: "Choose a time", icon: <ClockIcon /> },
      ]} />
  );
}
