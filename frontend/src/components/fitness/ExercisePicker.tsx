import { useState } from "react";
import { EXERCISES, same, usedExercises, type KnownExercise } from "../../fitness";
import type { ExerciseKind, Workout } from "../../types";
import { ClockIcon, PlusIcon, SearchIcon } from "../Icons";

const USED = 8;

/** Yours first, then all by muscle. Or one with a name of your own. */
export function ExercisePicker({ workouts, onPick }: { workouts: Workout[]; onPick: (exercise: { name: string; kind: ExerciseKind }) => void }) {
  const [query, setQuery] = useState("");
  const [used] = useState(() => usedExercises(workouts));
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  const fits = (e: KnownExercise) => words.every((w) => `${e.name} ${e.group}`.toLowerCase().includes(w));
  const others = EXERCISES.filter((e) => !used.some((u) => same(u.name, e.name)));
  const lists = new Map<string, KnownExercise[]>([["Yours", (words.length ? used : used.slice(0, USED)).filter(fits)]]);
  for (const e of [...(words.length ? [] : used.slice(USED)), ...others].filter(fits)) lists.set(e.group, [...(lists.get(e.group) ?? []), e]);
  const name = query.trim();
  const known = [...used, ...EXERCISES].some((e) => same(e.name, name));
  const first = [...lists.values()].flat()[0];
  return (
    <div className="picker exercise-picker" onKeyDown={(e) => {
      // Not to the form this may be in.
      if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
      e.preventDefault();
      if (name) onPick(first ?? { name, kind: "reps" });
    }}>
      <label className="picker-search"><SearchIcon /><input type="search" data-focus autoFocus value={query} maxLength={80} placeholder="Search or name one" aria-label="Search exercises" onChange={(e) => setQuery(e.target.value)} /></label>
      <div className="options">
        {[...lists].map(([group, items]) => items.length > 0 && (
          <section key={group} aria-label={group}>
            <h3>{group}</h3>
            {items.map((e) => <button key={e.name} type="button" onClick={() => onPick(e)}><span>{e.name}</span></button>)}
          </section>
        ))}
        {name && !known && (
          <section aria-label="Your own">
            <h3>Your own</h3>
            <button type="button" onClick={() => onPick({ name, kind: "reps" })}><PlusIcon /><span>Add “{name}”</span><small>counts reps</small></button>
            <button type="button" onClick={() => onPick({ name, kind: "time" })}><ClockIcon /><span>Add “{name}”</span><small>counts minutes</small></button>
          </section>
        )}
      </div>
    </div>
  );
}
