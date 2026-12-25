import { useState } from "react";
import type { Routine, Workout } from "../../types";
import { CheckIcon, CloseIcon, MinusIcon, OlderIcon, PlusIcon, TrashIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Growing } from "../ui/Growing";
import { ExercisePicker } from "./ExercisePicker";

/** Which exercises belong together, in which order, and how many sets of each. */
export function RoutineEditor({ start, isNew, workouts, onSave, onRemove, onClose }: {
  start: Routine;
  isNew: boolean;
  workouts: Workout[];
  onSave: (routine: Routine) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(start);
  const adding = usePopover();
  const { name, exercises } = form;
  const set = (next: Routine["exercises"]) => setForm({ ...form, exercises: next });
  const ready = !!name.trim() && exercises.length > 0;
  return (
    <form className="editor workout-editor" onSubmit={(e) => { e.preventDefault(); if (ready) onSave({ ...form, name: name.trim() }); }}>
      <div className="editor-title">
        <Growing className="title-input" value={name} maxLength={80} placeholder="Name, such as Push" autoFocus={isNew} data-focus={isNew || undefined} onChange={(text) => setForm({ ...form, name: text.replace(/\n/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); } }} />
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      <ul className="routine-list">
        {exercises.map((e, i) => {
          const sets = (count: number) => set(exercises.map((x, n) => (n === i ? { ...x, sets: count } : x)));
          return (
            <li key={`${e.name}-${i}`}>
              <button type="button" className="icon-button" disabled={i === 0} aria-label={`Move ${e.name} up`} title="Move up"
                onClick={() => set(exercises.map((x, n) => (n === i - 1 ? e : n === i ? exercises[i - 1] : x)))}><OlderIcon /></button>
              <strong>{e.name}</strong>
              <span className="set-count">
                <button type="button" aria-label={`Fewer sets of ${e.name}`} disabled={e.sets <= 1} onClick={() => sets(e.sets - 1)}><MinusIcon /></button>
                <span aria-live="polite">{e.sets} {e.sets === 1 ? "set" : "sets"}</span>
                <button type="button" aria-label={`More sets of ${e.name}`} disabled={e.sets >= 20} onClick={() => sets(e.sets + 1)}><PlusIcon /></button>
              </span>
              <button type="button" className="icon-button" aria-label={`Remove ${e.name}`} title="Remove" onClick={() => set(exercises.filter((_, n) => n !== i))}><CloseIcon /></button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="add-exercise" {...adding.trigger} disabled={exercises.length >= 40}><PlusIcon />Add an exercise</button>
      <div className="editor-actions">
        {onRemove && <button type="button" className="delete" aria-label="Delete routine" title="Delete routine" onClick={onRemove}><TrashIcon /></button>}
        <button type="submit" className="primary-button" disabled={!ready}><CheckIcon />Save routine</button>
      </div>
      {adding.anchor && (
        <Popover anchor={adding.anchor} label="Add an exercise" onClose={adding.close}>
          <ExercisePicker workouts={workouts} onPick={(e) => { set([...exercises, { name: e.name, kind: e.kind, sets: e.kind === "time" ? 1 : 3 }]); adding.close(); }} />
        </Popover>
      )}
    </form>
  );
}
