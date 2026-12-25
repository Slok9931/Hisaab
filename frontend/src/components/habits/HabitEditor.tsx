import { useEffect, useRef, useState } from "react";
import { bestAndWorst, daysSince, earliestDay, goalName, recentShare, streakName, streakOf, whenName } from "../../habits";
import { useNotifications } from "../../hooks/useNotifications";
import { addDays, dayName, timeName, today, weekdayName } from "../../tasks";
import type { Habit, HabitFields } from "../../types";
import { BellIcon, CalendarIcon, CheckIcon, CloseIcon, HabitsIcon, MinusIcon, PlusIcon, RepeatIcon, SunIcon, TargetIcon, TrashIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Property, TimePicker } from "../tasks/pickers";
import { LookPicker } from "../ui/CategoryForm";
import { CategoryIcon, HABIT_ICONS } from "../ui/CategoryIcon";
import { DayPicker } from "../ui/DayPicker";
import { Growing } from "../ui/Growing";
import { Options } from "../ui/Options";
import type { OnMark } from "./HabitCheck";
import { HabitMonth } from "./HabitMonth";
import { HabitYear } from "./HabitYear";

const MAX_GOAL = 100_000;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WORKDAYS = [0, 1, 2, 3, 4];

function GoalPicker({ form, onPick }: { form: HabitFields; onPick: (goal: Pick<HabitFields, "goal" | "unit">) => void }) {
  const [goal, setGoal] = useState(form.goal);
  const [unit, setUnit] = useState(form.unit);
  const limited = Math.min(Math.max(goal || 1, 1), MAX_GOAL);
  const done = () => onPick({ goal: limited, unit: unit.trim() });
  const keys = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); done(); } };
  return (
    <>
      <div className="stepper">
        <button type="button" aria-label="Fewer" disabled={goal <= 1} onClick={() => setGoal(limited - 1)}><MinusIcon /></button>
        <input inputMode="numeric" aria-label="How many a day" value={goal || ""} maxLength={6} onChange={(e) => setGoal(Number(e.target.value.replace(/\D/g, "")))} onKeyDown={keys} />
        <button type="button" aria-label="More" onClick={() => setGoal(limited + 1)}><PlusIcon /></button>
      </div>
      <input className="unit-input" value={unit} maxLength={20} placeholder="Of what? problems, minutes, pages…" aria-label="Of what" onChange={(e) => setUnit(e.target.value)} onKeyDown={keys} />
      <button type="button" className="primary-button" onClick={done}>{goalName({ goal: limited, unit: unit.trim() })} a day</button>
    </>
  );
}

function WhenPicker({ form, onChange, onClose }: { form: HabitFields; onChange: (when: Pick<HabitFields, "weekdays" | "per_week">) => void; onClose: () => void }) {
  const { weekdays, per_week } = form;
  const chosen = per_week ? [] : weekdays ?? ALL_DAYS;
  const workdays = weekdays?.join() === WORKDAYS.join();
  const toggle = (day: number) => {
    const days = chosen.includes(day) ? chosen.filter((d) => d !== day) : [...chosen, day].sort();
    if (days.length) onChange({ weekdays: days.length === 7 ? null : days, per_week: null });
  };
  return (
    <>
      <Options<"daily" | "work" | "some" | "week"> label="When" value={per_week ? "week" : !weekdays ? "daily" : workdays ? "work" : "some"}
        onPick={(choice) => {
          if (choice === "some") return;
          onChange({ weekdays: choice === "work" ? WORKDAYS : null, per_week: choice === "week" ? per_week ?? 3 : null });
          if (choice !== "week") onClose();
        }}
        options={[
          { value: "daily", label: "Every day", icon: <SunIcon /> },
          { value: "work", label: "Every weekday", icon: <CalendarIcon /> },
          { value: "week", label: "A number of times a week", icon: <RepeatIcon /> },
        ]} />
      {per_week ? (
        <div className="weekdays" role="group" aria-label="Times a week">
          <span>Times a week, on any days</span>
          {ALL_DAYS.map((d) => <button key={d} type="button" aria-pressed={per_week === d + 1} onClick={() => onChange({ weekdays: null, per_week: d + 1 })}>{d + 1}</button>)}
        </div>
      ) : (
        <div className="weekdays" role="group" aria-label="Certain days">
          <span>Certain days</span>
          {ALL_DAYS.map((d) => <button key={d} type="button" aria-pressed={chosen.includes(d)} aria-label={weekdayName(d, "long")} onClick={() => toggle(d)}>{weekdayName(d).slice(0, 2)}</button>)}
        </div>
      )}
      <button type="button" className="primary-button" onClick={onClose}>Done</button>
    </>
  );
}

/** For a streak from before you used Hisaab. */
function SincePicker({ habit, start, onPick }: { habit: Pick<Habit, "goal" | "weekdays" | "per_week" | "marks">; start: string | null; onPick: (since: string, marks: Record<string, number>) => void }) {
  const [since, setSince] = useState(start);
  const marks = since ? daysSince(habit, since) : {};
  const count = Object.keys(marks).length;
  return (
    <>
      <DayPicker value={since} min={earliestDay()} max={addDays(today(), -1)} opensAt={today()} onPick={setSince} />
      <p className="picker-note">{!since ? "Choose the day you started." : !count ? "Nothing is missing since then."
        : habit.per_week ? `Marks ${habit.per_week} of the days in each week before this one. You can correct them in the calendar.`
        : "Marks every day it was meant for, up to yesterday. You can correct them in the calendar."}</p>
      <button type="button" className="primary-button" disabled={!count} onClick={() => since && onPick(since, marks)}>{count ? `Mark ${count} ${count === 1 ? "day" : "days"} as done` : "Mark as done"}</button>
    </>
  );
}

function Progress({ habit, onMark }: { habit: Habit; onMark: OnMark }) {
  const streak = streakOf(habit);
  const share = recentShare(habit);
  const days = bestAndWorst(habit);
  return (
    <section className={`habit-progress c-${habit.colour}`} aria-label="Progress">
      <dl>
        <div><dt>In a row</dt><dd>{streakName(habit, streak.now)}</dd></div>
        <div><dt>Longest</dt><dd>{streakName(habit, streak.best)}</dd></div>
        <div><dt>Last 30 days</dt><dd>{share === null ? "–" : `${share}%`}</dd></div>
      </dl>
      <HabitMonth habit={habit} onMark={onMark} />
      <HabitYear habit={habit} weeks={53} />
      {days && <p>Best on {days.best}s, hardest on {days.worst}s</p>}
    </section>
  );
}

/** Sets everything about a habit, and shows how it is going. Changes to an existing one are saved when you leave it. */
export function HabitEditor({ habit, start, onSave, onMark, onFill, onRemove, onClose, onProblem }: {
  /** Null while adding a new one. */
  habit: Habit | null;
  start: HabitFields;
  /** A new one comes with the days it was done on before. */
  onSave: (fields: Partial<HabitFields>, marks?: Record<string, number>) => void;
  onMark?: OnMark;
  /** Marks many days at once. */
  onFill?: (marks: Record<string, number>) => void;
  /** Returns whether it was removed. */
  onRemove?: () => Promise<boolean>;
  onClose: () => void;
  onProblem: (message: string) => void;
}) {
  const [form, setForm] = useState(start);
  const [since, setSince] = useState<string | null>(null);
  const set = (fields: Partial<HabitFields>) => setForm((now) => ({ ...now, ...fields }));
  const look = usePopover();
  const notifications = useNotifications();
  const existing = !!habit;

  const saved = useRef(start);
  const discarded = useRef(false);
  const flush = () => {
    if (discarded.current) return;
    const next = { ...form, name: form.name.trim() || saved.current.name };
    const changed = Object.fromEntries(Object.entries(next).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(saved.current[key as keyof HabitFields]))) as Partial<HabitFields>;
    if (!Object.keys(changed).length) return;
    saved.current = next;
    onSave(changed);
  };
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    if (!existing) return;
    const hidden = () => { if (document.hidden) latest.current(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      latest.current();
    };
  }, [existing]);

  const submit = () => {
    if (!existing) {
      if (!form.name.trim()) return;
      onSave({ ...form, name: form.name.trim() }, since ? daysSince({ ...form, marks: {} }, since) : {});
    }
    onClose();
  };
  const turnOn = async () => {
    const problem = await notifications.toggle();
    if (problem) onProblem(problem);
  };

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="editor-title habit-title">
        <button type="button" className="habit-look" {...look.trigger} aria-label="Icon and colour" title="Icon and colour"><CategoryIcon category={form} /></button>
        <Growing className="title-input" value={form.name} maxLength={80} placeholder="What do you want to do regularly?" autoFocus={!habit} data-focus={habit ? undefined : true}
          onChange={(name) => set({ name: name.replace(/\n/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (habit) (e.currentTarget as HTMLElement).blur(); else submit(); } }} />
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      {look.anchor && (
        <Popover anchor={look.anchor} label="Icon and colour" onClose={look.close}>
          <div className="picker category-form"><LookPicker look={form} icons={HABIT_ICONS} onChange={set} /></div>
        </Popover>
      )}
      {habit && onMark && <Progress habit={{ ...habit, ...form }} onMark={onMark} />}
      <div className="property-card">
        <Property icon={<RepeatIcon />} label="When" value={whenName(form)}>
          {(close) => <WhenPicker form={form} onChange={set} onClose={close} />}
        </Property>
        <Property icon={<TargetIcon />} label="Goal a day" value={goalName(form)}>
          {(close) => <GoalPicker form={form} onPick={(goal) => { set(goal); close(); }} />}
        </Property>
        <Property icon={<HabitsIcon />} label="Doing it since" empty={habit ? "Fill in" : "Today"} value={since && dayName(since)} onClear={habit ? undefined : () => setSince(null)}>
          {(close) => (
            <SincePicker habit={{ ...form, marks: habit?.marks ?? {} }} start={since} onPick={(day, marks) => {
              if (habit) onFill?.(marks);
              else setSince(day);
              close();
            }} />
          )}
        </Property>
        <Property icon={<BellIcon />} label="Reminder" tone="amber" value={form.remind_time && timeName(form.remind_time)} onClear={() => set({ remind_time: null })}>
          {(close) => <TimePicker value={form.remind_time} onPick={(remind_time) => { set({ remind_time }); close(); }} />}
        </Property>
        {form.remind_time && (
          <p className="editor-hint">
            {notifications.on ? "It doesn't come if you are done already." : "Notifications are off on this device, so reminders won't show here."}
            {!notifications.on && notifications.supported && <button type="button" disabled={notifications.busy} onClick={() => void turnOn()}>Turn on</button>}
          </p>
        )}
      </div>
      <div className="editor-actions">
        {onRemove && (
          <button type="button" className="delete" aria-label="Delete habit" title="Delete habit" onClick={async () => {
            discarded.current = true;
            if (!(await onRemove())) discarded.current = false;
          }}><TrashIcon /></button>
        )}
        <button type="submit" className="primary-button" disabled={!habit && !form.name.trim()}>{habit ? <CheckIcon /> : <PlusIcon />}{habit ? "Done" : "Add habit"}</button>
      </div>
    </form>
  );
}
