import { useState, type ReactNode } from "react";
import { addDays, minutesBefore, nextHour, reminderAt, reminderChoices, timeName, toDate, today } from "../../tasks";
import type { TaskFields } from "../../types";
import {
  BackIcon, BellIcon, BellOffIcon, ClockIcon, CloseIcon, ForwardIcon, MoonIcon, NextWeekIcon, NoDateIcon, SunIcon,
  SunriseIcon, SunsetIcon,
} from "../Icons";
import { Popover, usePopover } from "../Popover";
import { DayPicker } from "../ui/DayPicker";
import { Options } from "../ui/Options";
import { TimeWheels } from "../ui/TimeWheels";

/** A line in the editor that opens its own picker. */
export function Property({ icon, label, value, tone = "", onClear, children }: {
  icon: ReactNode;
  label: string;
  /** Null when it isn't set. */
  value: string | null;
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
        <span className="property-value">{value ?? "None"}</span>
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
