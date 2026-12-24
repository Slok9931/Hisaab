import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { isTouch } from "../../device";
import { useNotifications } from "../../hooks/useNotifications";
import {
  dayName, endName, minutesBefore, PRIORITIES, reminderAt, reminderChoices, reminderName, repeatName, timeName, today,
} from "../../tasks";
import type { Task, TaskFields, TaskSection } from "../../types";
import {
  BellIcon, CalendarIcon, CheckIcon, ClockIcon, CloseIcon, EndIcon, FlagIcon, FolderIcon, NotesIcon, PlusIcon, RepeatIcon,
  TrashIcon,
} from "../Icons";
import { CategoryIcon } from "../ui/CategoryIcon";
import { Options } from "../ui/Options";
import { DuePicker, EndPicker, Property, ReminderPicker, RepeatPicker, TimePicker } from "./pickers";

const NO_REPEAT = { repeat: "none", repeat_days: null, repeat_until: null, repeat_left: null } as const;

/** Text that grows with what you type. */
function Growing({ value, onChange, ...rest }: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  placeholder: string;
  maxLength: number;
  autoFocus?: boolean;
  "data-focus"?: true;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = box.current;
    if (!el) return; // The editor was just closed.
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  // Also once the sheet it is in has opened, and when the phone is turned.
  useEffect(() => {
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      fit();
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <textarea ref={box} rows={1} value={value} aria-label={rest.placeholder}
      onChange={(e) => onChange(e.target.value)} {...rest} />
  );
}

/** Sets everything about a task. Changes to an existing one are saved when you leave it. */
export function TaskEditor({ task, start, sections, onSave, onRemove, onToggle, onClose, onProblem }: {
  /** Null while adding a new one. */
  task: Task | null;
  start: TaskFields;
  sections: TaskSection[];
  onSave: (fields: Partial<TaskFields>) => void;
  /** Returns whether it was removed. */
  onRemove?: () => Promise<boolean>;
  onToggle?: () => void;
  onClose: () => void;
  onProblem: (message: string) => void;
}) {
  const [form, setForm] = useState(start);
  const [step, setStep] = useState("");
  const notifications = useNotifications();
  const section = sections.find((s) => s.id === form.section_id);
  const before = minutesBefore(form);
  const set = (fields: Partial<TaskFields>) => setForm((now) => ({ ...now, ...fields }));

  /** Moves the reminder along with the date, if it is tied to it. */
  const setDue = (due_date: string | null, due_time: string | null) => {
    const time = due_date && due_time;
    const fields: Partial<TaskFields> = { due_date, due_time: time };
    if (!due_date) Object.assign(fields, NO_REPEAT);
    // Otherwise it would end before it starts.
    else if (form.repeat_until && form.repeat_until < due_date) fields.repeat_until = null;
    if (before !== null) {
      const fits = reminderChoices(time).some(([m]) => m === before);
      fields.remind_local = due_date ? reminderAt(due_date, time, fits ? before : 0) : null;
    }
    set(fields);
  };

  const withStep = () => {
    if (!step.trim()) return form;
    return { ...form, steps: [...form.steps, { text: step.trim(), done: false }] };
  };
  const addStep = () => { setForm(withStep()); setStep(""); };

  const saved = useRef(start);
  const discarded = useRef(false);
  const flush = () => {
    if (discarded.current) return;
    const now = withStep();
    const title = now.title.trim() || saved.current.title;
    const next: TaskFields = { ...now, title, steps: now.steps.filter((s) => s.text.trim()) };
    const changed = Object.fromEntries(
      Object.entries(next).filter(([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(saved.current[key as keyof TaskFields])),
    ) as Partial<TaskFields>;
    if (!Object.keys(changed).length) return;
    saved.current = next;
    onSave(changed);
  };
  const latest = useRef(flush);
  latest.current = flush;
  const existing = !!task;
  useEffect(() => {
    if (!existing) return;
    const hidden = () => { if (document.hidden) latest.current(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      latest.current();
    };
  }, [existing]);

  const create = () => {
    const now = withStep();
    if (!now.title.trim()) return;
    onSave({ ...now, title: now.title.trim() });
    onClose();
  };

  const turnOn = async () => {
    const problem = await notifications.toggle();
    if (problem) onProblem(problem);
  };

  const reminder = form.remind_local && (
    before === null ? reminderName(form.remind_local)
      : reminderChoices(form.due_time).find(([minutes]) => minutes === before)![1]
  );
  const steps = form.steps.map((s, i) => ({ ...s, i }));

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); if (existing) onClose(); else create(); }}>
      <div className="editor-title">
        {task && (
          <button type="button" className={`check p${form.priority}`} role="checkbox" aria-checked={!!task.completed_at}
            aria-label={task.completed_at ? "Reopen this task" : "Complete this task"} onClick={() => { flush(); onToggle?.(); }}><CheckIcon /></button>
        )}
        <Growing className="title-input" value={form.title} maxLength={500} placeholder={task ? "Task name" : "What needs doing?"}
          autoFocus={!task || !isTouch()} data-focus={task ? undefined : true} onChange={(title) => set({ title: title.replace(/\n/g, " ") })}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (task) e.currentTarget instanceof HTMLElement && e.currentTarget.blur();
            else create();
          }} />
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      <div className="editor-notes">
        <NotesIcon />
        <Growing className="notes-input" value={form.notes} maxLength={5000} placeholder="Notes" onChange={(notes) => set({ notes })} />
      </div>

      <ul className="steps-list">
        {steps.map((s) => (
          <li key={s.i} className={s.done ? "done" : ""}>
            <button type="button" className="check small" role="checkbox" aria-checked={s.done} aria-label={`Step: ${s.text}`}
              onClick={() => set({ steps: form.steps.map((x, i) => (i === s.i ? { ...x, done: !x.done } : x)) })}><CheckIcon /></button>
            <input value={s.text} maxLength={300} aria-label="Step"
              onChange={(e) => set({ steps: form.steps.map((x, i) => (i === s.i ? { ...x, text: e.target.value } : x)) })} />
            <button type="button" className="icon-button" aria-label={`Remove step ${s.text}`}
              onClick={() => set({ steps: form.steps.filter((_, i) => i !== s.i) })}><CloseIcon /></button>
          </li>
        ))}
        {form.steps.length < 50 && (
          <li>
            <PlusIcon />
            <input value={step} maxLength={300} placeholder="Add a step" aria-label="Add a step" enterKeyHint="next"
              onChange={(e) => setStep(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); addStep(); }
              }} />
          </li>
        )}
      </ul>

      <div className="property-card">
        <Property icon={<CalendarIcon />} label="Due date" value={form.due_date && dayName(form.due_date)} onClear={() => setDue(null, null)}>
          {(close) => <DuePicker value={form.due_date} onPick={(day) => { setDue(day, form.due_time); close(); }} />}
        </Property>
        <Property icon={<ClockIcon />} label="Time" value={form.due_time && timeName(form.due_time)} onClear={() => setDue(form.due_date, null)}>
          {(close) => <TimePicker value={form.due_time} onPick={(time) => { setDue(form.due_date ?? today(), time); close(); }} />}
        </Property>
        {form.due_date && (
          <Property icon={<RepeatIcon />} label="Repeat" value={form.repeat === "none" ? null : repeatName(form)} onClear={() => set(NO_REPEAT)}>
            {(close) => (
              <RepeatPicker form={form} onClose={close} onChange={(rule, due) => {
                if (due !== form.due_date) setDue(due, form.due_time);
                set(rule.repeat === "none" ? NO_REPEAT : rule);
              }} />
            )}
          </Property>
        )}
        {form.due_date && form.repeat !== "none" && (
          <Property icon={<EndIcon />} label="Ends" empty="Never" value={endName(form)} onClear={() => set({ repeat_until: null, repeat_left: null })}>
            {(close) => <EndPicker form={form} onPick={(end) => { set(end); close(); }} />}
          </Property>
        )}
      </div>
      <div className="property-card">
        <Property icon={<BellIcon />} label="Reminder" tone="amber" value={reminder} onClear={() => set({ remind_local: null })}>
          {(close) => <ReminderPicker form={form} onPick={(remind_local) => { set({ remind_local }); close(); }} />}
        </Property>
        {form.remind_local && !notifications.on && (
          <p className="editor-hint">
            Notifications are off on this device, so reminders won't show here.
            {notifications.supported && <button type="button" disabled={notifications.busy} onClick={() => void turnOn()}>Turn on</button>}
          </p>
        )}
      </div>
      <div className="property-card">
        <Property icon={section ? <CategoryIcon category={section} /> : <FolderIcon />} label="Section" value={section?.name ?? null} onClear={() => set({ section_id: null })}>
          {(close) => (
            <Options<string | null> label="Section" value={form.section_id} onPick={(section_id) => { set({ section_id }); close(); }}
              options={[{ value: null, label: "No section" }, ...sections.map((s) => ({ value: s.id, label: s.name, icon: <CategoryIcon category={s} /> }))]} />
          )}
        </Property>
        <div className="priorities" role="radiogroup" aria-label="Priority">
          {PRIORITIES.map((name, i) => (
            <button key={name} type="button" role="radio" className={`p${i}`} aria-checked={form.priority === i}
              aria-label={i ? `${name} priority` : "No priority"} onClick={() => set({ priority: i })}><FlagIcon />{name}</button>
          ))}
        </div>
      </div>

      <div className="editor-actions">
        {onRemove && (
          <button type="button" className="delete" aria-label="Delete task" title="Delete task"
            onClick={async () => {
              discarded.current = true; // Leaving it closes the editor, which would save.
              if (!(await onRemove())) discarded.current = false;
            }}><TrashIcon /></button>
        )}
        <button type="submit" className="primary-button" disabled={!task && !form.title.trim()}>
          {task ? <CheckIcon /> : <PlusIcon />}{task ? "Done" : "Add task"}
        </button>
      </div>
    </form>
  );
}
