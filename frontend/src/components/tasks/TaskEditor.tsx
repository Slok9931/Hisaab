import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { isTouch } from "../../device";
import { useNotifications } from "../../hooks/useNotifications";
import {
  addDays, minutesBefore, nextHour, PRIORITIES, reminderAt, reminderChoices, REPEATS, today,
} from "../../tasks";
import type { Repeat, Task, TaskFields, TaskSection } from "../../types";
import { CheckIcon, CloseIcon, PlusIcon } from "../Icons";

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
    box.current!.style.height = "auto";
    box.current!.style.height = `${box.current!.scrollHeight}px`;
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

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="editor-line"><span>{label}</span><div>{children}</div></div>
);

/** Sets everything about a task. Changes to an existing one are saved when you leave it. */
export function TaskEditor({ task, start, sections, onSave, onRemove, onToggle, onClose, onProblem }: {
  /** Null while adding a new one. */
  task: Task | null;
  start: TaskFields;
  sections: TaskSection[];
  onSave: (fields: Partial<TaskFields>) => void;
  /** Returns whether it was removed. */
  onRemove?: () => boolean;
  onToggle?: () => void;
  onClose: () => void;
  onProblem: (message: string) => void;
}) {
  const [form, setForm] = useState(start);
  const [step, setStep] = useState("");
  const notifications = useNotifications();
  const before = minutesBefore(form);
  const set = (fields: Partial<TaskFields>) => setForm((now) => ({ ...now, ...fields }));

  /** Moves the reminder along with the date, if it is tied to it. */
  const setDue = (due_date: string | null, due_time: string | null) => {
    const time = due_date && due_time;
    const fields: Partial<TaskFields> = { due_date, due_time: time };
    if (!due_date) fields.repeat = "none";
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

  const now = today();
  const quick: [string, string][] = [["Today", now], ["Tomorrow", addDays(now, 1)], ["Next week", addDays(now, 7)]];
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
      <Growing className="notes-input" value={form.notes} maxLength={5000} placeholder="Notes" onChange={(notes) => set({ notes })} />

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

      <div className="choices" role="group" aria-label="Due">
        {quick.map(([label, day]) => (
          <button key={label} type="button" aria-pressed={form.due_date === day}
            onClick={() => setDue(form.due_date === day ? null : day, form.due_time)}>{label}</button>
        ))}
      </div>
      <Line label="Due date">
        <input type="date" aria-label="Due date" value={form.due_date ?? ""} onChange={(e) => setDue(e.target.value || null, form.due_time)} />
        {form.due_date && <button type="button" className="clear" onClick={() => setDue(null, null)} aria-label="Remove due date"><CloseIcon /></button>}
      </Line>
      {form.due_date && (
        <Line label="Time">
          <input type="time" aria-label="Due time" value={form.due_time ?? ""} onChange={(e) => setDue(form.due_date, e.target.value || null)} />
          {form.due_time && <button type="button" className="clear" onClick={() => setDue(form.due_date, null)} aria-label="Remove time"><CloseIcon /></button>}
        </Line>
      )}
      <Line label="Reminder">
        <select aria-label="Reminder" value={!form.remind_local ? "none" : (before ?? "custom")}
          onChange={(e) => {
            const { value } = e.target;
            set({
              remind_local: value === "none" ? null
                : value === "custom" ? (form.remind_local ?? nextHour())
                : reminderAt(form.due_date!, form.due_time, Number(value)),
            });
          }}>
          <option value="none">None</option>
          {form.due_date && reminderChoices(form.due_time).map(([m, label]) => <option key={m} value={m}>{label}</option>)}
          <option value="custom">Choose a time</option>
        </select>
      </Line>
      {form.remind_local && before === null && (
        <Line label="Remind me at">
          <input type="datetime-local" aria-label="Remind me at" value={form.remind_local}
            onChange={(e) => e.target.value && set({ remind_local: e.target.value.slice(0, 16) })} />
        </Line>
      )}
      {form.remind_local && !notifications.on && (
        <p className="editor-hint">
          Reminders arrive as notifications, which are off on this device.
          {notifications.supported && <button type="button" disabled={notifications.busy} onClick={() => void turnOn()}>Turn on</button>}
        </p>
      )}
      {form.due_date && (
        <Line label="Repeat">
          <select aria-label="Repeat" value={form.repeat} onChange={(e) => set({ repeat: e.target.value as Repeat })}>
            {Object.entries(REPEATS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Line>
      )}
      <Line label="Section">
        <select aria-label="Section" value={form.section_id ?? ""} onChange={(e) => set({ section_id: e.target.value || null })}>
          <option value="">No section</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Line>
      <div className="editor-line stacked">
        <span>Priority</span>
        <div className="choices" role="group" aria-label="Priority">
          {PRIORITIES.map((name, i) => (
            <button key={name} type="button" className={`p${i}`} aria-pressed={form.priority === i} onClick={() => set({ priority: i })}>{name}</button>
          ))}
        </div>
      </div>

      <div className="editor-actions">
        {onRemove && <button type="button" className="danger" onClick={() => { discarded.current = onRemove(); }}>Delete</button>}
        <button type="submit" className="primary-button" disabled={!task && !form.title.trim()}>{task ? "Done" : "Add task"}</button>
      </div>
    </form>
  );
}
