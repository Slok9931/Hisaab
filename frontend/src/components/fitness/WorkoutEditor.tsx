import { useEffect, useRef, useState } from "react";
import { beats, bestBefore, countSets, doneSets, emptySet, FIRST_WORKOUT_DAY, gymHabit, isDone, lastTime, number, routineOf, setName, volume } from "../../fitness";
import { isDone as isTicked } from "../../habits";
import { dayInSentence, dayName, today } from "../../tasks";
import type { Exercise, Habit, Routine, Workout, WorkoutSet } from "../../types";
import { AwardIcon, BookmarkIcon, CalendarIcon, CheckIcon, CloseIcon, DoneIcon, MinusIcon, PlusIcon, TrashIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { DayPicker } from "../ui/DayPicker";
import { Growing } from "../ui/Growing";
import { ExercisePicker } from "./ExercisePicker";
import { NumberField } from "./NumberField";

const SAVE_MS = 800;
const RETRY_MS = 10_000;

function ExerciseCard({ exercise, workout, workouts, onChange, onRemove }: {
  exercise: Exercise;
  workout: Workout;
  workouts: Workout[];
  onChange: (sets: WorkoutSet[]) => void;
  onRemove: () => void;
}) {
  const { name, kind, sets } = exercise;
  const last = lastTime(workouts, name, workout);
  const best = bestBefore(workouts, name, workout);
  const change = (i: number, fields: Partial<WorkoutSet>) => onChange(sets.map((s, n) => (n === i ? { ...s, ...fields } : s)));
  /** What was in a set before it was unticked. Ticking it again brings it back. */
  const unticked = useRef<Record<number, WorkoutSet>>({});
  /** What to do in this set: the same as last time, or as in the set before. */
  const hintFor = (i: number) => unticked.current[i] ?? last?.sets[i] ?? sets.slice(0, i).reverse().find(isDone) ?? last?.sets.at(-1) ?? null;
  const top = doneSets(exercise).reduce<WorkoutSet | null>((now, s) => (!now || beats(s, now) ? s : now), null);
  return (
    <section className="exercise" aria-label={name}>
      <header>
        <h3>{name}</h3>
        <button type="button" className="icon-button" aria-label={`Remove ${name}`} title="Remove" onClick={onRemove}><CloseIcon /></button>
      </header>
      {last && <p>{dayName(last.day)}: {last.sets.map(setName).join(", ")}</p>}
      <ol>
        {sets.map((set, i) => {
          const hint = hintFor(i);
          const done = isDone(set);
          const record = best && set === top && beats(set, best);
          const text = (value: number | null | undefined) => (value == null ? "–" : number(value, 2));
          return (
            <li key={i} className={done ? "done" : ""}>
              <span className="set-number">{record ? <span title="Your best so far" role="img" aria-label={`Set ${i + 1}, your best so far`}><AwardIcon /></span> : i + 1}</span>
              {kind === "reps" ? (
                <>
                  <label><NumberField value={set.weight} max={1000} label={`Set ${i + 1}, kilograms`} placeholder={text(hint?.weight)} onChange={(weight) => change(i, { weight })} />kg</label>
                  <label><NumberField whole value={set.reps} max={1000} label={`Set ${i + 1}, reps`} placeholder={text(hint?.reps)}
                    // The weight in grey is the one you mean if you only fill in the reps.
                    onChange={(reps) => change(i, { reps: reps || null, ...(reps && set.reps === null && set.weight === null && hint?.weight ? { weight: hint.weight } : {}) })} />reps</label>
                </>
              ) : (
                <>
                  <label><NumberField value={set.seconds && set.seconds / 60} max={1440} label={`Set ${i + 1}, minutes`} placeholder={hint?.seconds ? text(hint.seconds / 60) : "–"} onChange={(m) => change(i, { seconds: m ? Math.max(1, Math.round(m * 60)) : null })} />min</label>
                  <label><NumberField value={set.km} max={500} label={`Set ${i + 1}, kilometres`} placeholder={text(hint?.km)} onChange={(km) => change(i, { km })} />km</label>
                </>
              )}
              <button type="button" className="set-check" role="checkbox" aria-checked={done} aria-label={`Set ${i + 1} done`} disabled={!done && !hint}
                onClick={() => { if (done) unticked.current[i] = set; else delete unticked.current[i]; change(i, done ? emptySet() : { ...hint, ...Object.fromEntries(Object.entries(set).filter(([, v]) => v !== null)) }); }}><CheckIcon /></button>
            </li>
          );
        })}
      </ol>
      <div className="set-tools">
        <button type="button" disabled={sets.length >= 40} onClick={() => onChange([...sets, emptySet()])}><PlusIcon />Add a set</button>
        {sets.length > 1 && <button type="button" onClick={() => onChange(sets.slice(0, -1))}><MinusIcon />Remove the last</button>}
      </div>
    </section>
  );
}

/** Notes a workout set by set. It is saved while you are at it. */
export function WorkoutEditor({ start, isNew, workouts, routines, habits, onSave, onRemove, onSaveRoutine, onClose }: {
  start: Workout;
  isNew: boolean;
  workouts: Workout[];
  routines: Routine[];
  habits: Habit[];
  /** Resolves to whether it was saved. */
  onSave: (workout: Workout) => Promise<boolean>;
  onRemove?: () => void;
  /** Keeps its exercises as a routine. */
  onSaveRoutine: (workout: Workout) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(start);
  const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  const set = (fields: Partial<Workout>) => setForm((now) => ({ ...now, ...fields }));
  const adding = usePopover();
  const days = usePopover();

  const kept = useRef(JSON.stringify(start));
  const gone = useRef(false);
  const removed = useRef(false);
  const flush = async () => {
    const next = { ...form, name: form.name.trim() || start.name || "Workout" };
    const text = JSON.stringify(next);
    // Only looking at a routine isn't a workout yet.
    if (removed.current || text === kept.current || (isNew && !next.exercises.length)) return;
    const before = kept.current;
    kept.current = text;
    if (!gone.current) setState("saving");
    const done = await onSave(next);
    if (!done && kept.current === text) kept.current = before;
    if (!gone.current) setState(done ? "saved" : "failed");
  };
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const timer = setTimeout(() => void latest.current(), SAVE_MS);
    return () => clearTimeout(timer);
  }, [form]);
  useEffect(() => {
    if (state !== "failed") return;
    const timer = setTimeout(() => void latest.current(), RETRY_MS);
    return () => clearTimeout(timer);
  }, [state]);
  useEffect(() => {
    gone.current = false;
    const hidden = () => { if (document.hidden) void latest.current(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      gone.current = true;
      void latest.current();
    };
  }, []);

  const sets = countSets(form);
  const lifted = volume(form);
  const kind = routineOf(form, routines);
  const gym = gymHabit(habits);
  return (
    <form className="editor workout-editor" onSubmit={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => {
      // On to the next field, rather than out of the workout.
      if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || !e.target.closest(".exercise")) return;
      e.preventDefault();
      const fields = [...e.currentTarget.querySelectorAll<HTMLInputElement>(".exercise input")];
      const next = fields[fields.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    }}>
      <div className="editor-title">
        <Growing className="title-input" value={form.name} maxLength={80} placeholder="Name of the workout" onChange={(name) => set({ name: name.replace(/\n/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); } }} />
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      <div className="workout-line">
        <button type="button" className="choice set" aria-label={`Day: ${dayName(form.day)}`} {...days.trigger}><CalendarIcon /><span>{dayName(form.day)}</span></button>
        <span>{sets ? `${sets} ${sets === 1 ? "set" : "sets"}${lifted ? `, ${number(lifted, 0)} kg` : ""}` : "No sets yet"}</span>
        <small role="status" className={state}>{{ "": "", saving: "Saving…", saved: "Saved", failed: "Not saved yet, trying again" }[state]}</small>
      </div>
      {sets > 0 && gym && isTicked(gym, form.day) && <p className="habit-ticked"><DoneIcon />{gym.name} is ticked for {dayInSentence(form.day)}</p>}
      {days.anchor && (
        <Popover anchor={days.anchor} label="Day" onClose={days.close}>
          <div className="picker"><DayPicker value={form.day} min={FIRST_WORKOUT_DAY()} max={today()} onPick={(day) => { set({ day }); days.close(); }} /></div>
        </Popover>
      )}
      {form.exercises.map((exercise, i) => (
        <ExerciseCard key={`${exercise.name}-${i}`} exercise={exercise} workout={form} workouts={workouts}
          onChange={(next) => set({ exercises: form.exercises.map((e, n) => (n === i ? { ...e, sets: next } : e)) })}
          onRemove={() => set({ exercises: form.exercises.filter((_, n) => n !== i) })} />
      ))}
      {!form.exercises.length && <p className="workout-empty">Add what you do, and note each set. Next time you see what you did {dayInSentence(form.day)}.</p>}
      <button type="button" className="add-exercise" {...adding.trigger} disabled={form.exercises.length >= 40}><PlusIcon />Add an exercise</button>
      <textarea className="workout-note" rows={2} value={form.note} maxLength={2000} placeholder="Note: how it felt, what to change" aria-label="Note" onChange={(e) => set({ note: e.target.value })} />
      {form.exercises.length > 0 && (kind?.alike
        ? <p className="save-routine kept" role="status"><DoneIcon />Kept as the routine “{kind.routine.name}”</p>
        : <button type="button" className="save-routine" onClick={() => onSaveRoutine(form)}><BookmarkIcon />{kind ? `Update the routine “${kind.routine.name}”` : "Keep as a routine"}</button>)}
      <div className="editor-actions">
        {onRemove && <button type="button" className="delete" aria-label="Delete workout" title="Delete workout" onClick={() => { removed.current = true; onRemove(); }}><TrashIcon /></button>}
        <button type="submit" className="primary-button"><CheckIcon />Done</button>
      </div>
      {adding.anchor && (
        <Popover anchor={adding.anchor} label="Add an exercise" onClose={adding.close}>
          <ExercisePicker workouts={workouts} onPick={({ name, kind }) => {
            const count = lastTime(workouts, name, form)?.sets.length ?? (kind === "time" ? 1 : 3);
            set({ exercises: [...form.exercises, { name, kind, sets: Array.from({ length: count }, emptySet) }] });
            adding.close();
          }} />
        </Popover>
      )}
    </form>
  );
}
