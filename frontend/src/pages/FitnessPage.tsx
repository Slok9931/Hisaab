import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eaten, FoodDays, GoalsForm, MealCard, MealTiles, RoutineTiles, WeekNumbers, WeekStrip, WeightCard, WorkoutRow, WorkoutWeeks } from "../components/fitness/cards";
import { FoodEditor, FoodLine } from "../components/fitness/FoodEditor";
import { Exercises, FoodProgress, Muscles, NewBests, Numbers, PERIODS, TrainingDays, type Period } from "../components/fitness/progress";
import { RoutineEditor } from "../components/fitness/RoutineEditor";
import { WorkoutEditor } from "../components/fitness/WorkoutEditor";
import { Card } from "../components/expenses/Overview";
import {
  BackIcon, CloseIcon, DoneIcon, FitnessIcon, ForwardIcon, MealIcon, MoreIcon, PlayIcon, PlusIcon, RepeatIcon, RetryIcon, SunIcon, TargetIcon, TrendIcon,
  UndoIcon,
} from "../components/Icons";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { Split } from "../components/ui/Columns";
import { useConfirm } from "../components/ui/Confirm";
import { SidePanel } from "../components/ui/SidePanel";
import { isPhone } from "../device";
import {
  byTurn, FIRST_FOOD_DAY, isUsed, MEALS, mealNow, newId, number, on, ownFoods, planOf, real, recordsOf, routineOf, startFrom, totalOf,
} from "../fitness";
import { useFitness } from "../hooks/useFitness";
import { useHabits } from "../hooks/useHabits";
import { useRoomy } from "../hooks/useRoomy";
import { weekOf } from "../jobs";
import { addDays, dayName, toDate, today } from "../tasks";
import type { Food, Meal, Routine, Workout } from "../types";

const VIEWS = {
  today: { name: "Today", icon: <SunIcon /> },
  workouts: { name: "Workouts", icon: <FitnessIcon /> },
  food: { name: "Food", icon: <MealIcon /> },
  progress: { name: "Progress", icon: <TrendIcon /> },
};
type View = keyof typeof VIEWS;
const VIEW_KEY = "hisaab:fitness-view";
const TOAST_MS = 6000;
/** Weeks of workouts to show at first. */
const WEEKS = 8;

const viewNamed = (name: string | null) => (name && name in VIEWS ? (name as View) : null);

type Editing =
  | { type: "workout"; item: Workout; isNew: boolean }
  | { type: "routine"; item: Routine; isNew: boolean }
  | { type: "food"; item: Food | null; day: string; meal: Meal; key: string };

/** The next routine to do, or a workout from nothing. */
function StartList({ routines, onStart }: { routines: Routine[]; onStart: (routine: Routine | null) => void }) {
  return (
    <div className="options start-list">
      {routines.map((r) => (
        <button key={r.id} type="button" onClick={() => onStart(r)}><span className="category-icon c-violet"><PlayIcon /></span><span><strong>{r.name}</strong><small>{r.exercises.map((e) => e.name).join(", ")}</small></span><ForwardIcon /></button>
      ))}
      <button type="button" onClick={() => onStart(null)}><span className="category-icon"><PlusIcon /></span><span><strong>{routines.length ? "Something else" : "Empty workout"}</strong><small>Add exercises as you go</small></span><ForwardIcon /></button>
    </div>
  );
}

/** Workouts, food and body weight. */
export function FitnessPage({ part }: { part: string | null }) {
  const { fitness, error, setError, load, putWorkout, putRoutine, putFood, remove, weigh, setGoals } = useFitness();
  const [view, setView] = useState<View>(() => viewNamed(part) ?? viewNamed(sessionStorage.getItem(VIEW_KEY)) ?? "today");
  const { habits } = useHabits();
  /** Null is today, also when that becomes another day. */
  const [picked, setPicked] = useState<string | null>(null);
  const now = today();
  const day = picked ?? now;
  const setDay = (next: string) => setPicked(next === now ? null : next);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [line, setLine] = useState("");
  const [weeks, setWeeks] = useState(WEEKS);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  /** What didn't get to the server, to try it again. */
  const [unsaved, setUnsaved] = useState<{ id: string; name: string; save: () => Promise<boolean> }[]>([]);
  const settings = usePopover();
  const [goalsOpen, setGoalsOpen] = useState(false);
  const confirm = useConfirm();
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const roomy = useRoomy(scroll);

  useEffect(() => sessionStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => { const next = viewNamed(part); if (next) setView(next); }, [part]);
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [view]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const workouts = useMemo(() => fitness?.workouts ?? [], [fitness]);
  const records = useMemo(() => recordsOf(workouts), [workouts]);
  const [chosenPeriod, setPeriod] = useState<Period | null>(null);
  // Three months would be mostly empty for someone who has just begun.
  const period = chosenPeriod ?? ([workouts, fitness?.food ?? []].some((l) => l.length && l.at(-1)!.day <= addDays(now, -28)) ? "quarter" : "month");
  const own = useMemo(() => ownFoods(fitness?.food ?? []), [fitness]);
  const doing = editing?.type === "workout" && editing.isNew ? editing.item : null;
  // The open workout doesn't count yet, so that the routines stay in place while you do it.
  const routines = useMemo(() => byTurn(fitness?.routines ?? [], workouts.filter((w) => w.id !== doing?.id)), [fitness, workouts, doing?.id]);
  const openRoutine = editing?.type === "routine" ? editing.item.id : doing ? routineOf(doing, routines)?.routine.id : undefined;
  const close = () => setEditing(null);

  const start = (routine: Routine | null) => { setEditing({ type: "workout", item: startFrom(routine, now), isNew: true }); };
  const openWorkout = (item: Workout) => setEditing({ type: "workout", item, isNew: false });
  const newRoutine = () => setEditing({ type: "routine", item: { id: newId(), name: "", exercises: [] }, isNew: true });
  const addFood = (meal: Meal = mealNow(), on_ = day) => setEditing({ type: "food", item: null, day: on_, meal, key: newId() });
  /** Keeps it if it can't be saved. */
  const keep = async (id: string, name: string, save: () => Promise<boolean>) => {
    const saved = await save();
    setUnsaved((all) => [...all.filter((u) => u.id !== id), ...(saved ? [] : [{ id, name, save }])]);
    return saved;
  };
  const saveWorkout = (item: Workout) => keep(item.id, item.name, () => putWorkout(item));
  const retry = async () => { for (const { id, name, save } of unsaved) await keep(id, name, save); };
  const saveFood = (items: Food[], isNew: boolean) => {
    close();
    void keep(items[0].id, items.map((f) => f.name).join(", "), () => putFood(items)).then((saved) => { if (!saved) setToast(null); });
    if (isNew) setToast({ text: `Added ${number(totalOf(items).kcal, 0)} kcal to ${MEALS[items[0].meal].toLowerCase()}`, undo: () => void remove("food", items.map((f) => f.id)) });
  };
  /** At once, and with a way back. */
  const removeItem = (kind: "workouts" | "food", item: Workout | Food) => {
    close();
    setUnsaved((all) => all.filter((u) => u.id !== item.id));
    void remove(kind, [item.id]);
    setToast({ text: `Deleted ${item.name}`, undo: () => void (kind === "food" ? putFood([item as Food]) : putWorkout(item as Workout)) });
  };
  const saveRoutine = (item: Routine) => keep(item.id, item.name, () => putRoutine(item));
  const removeRoutine = async (routine: Routine) => {
    if (!(await confirm({ title: `Delete “${routine.name}”?`, text: "Workouts you did with it are kept.", action: "Delete" }))) return;
    close();
    void remove("routines", [routine.id]);
  };
  const keepRoutine = (workout: Workout) => {
    const old = routineOf(workout, fitness?.routines ?? [])?.routine;
    void saveRoutine({ id: old?.id ?? newId(), name: old?.name ?? (workout.name.trim() || "Workout"), exercises: planOf(workout) });
  };

  const empty = (title: string, text: string, icon: ReactNode) => <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p></div>;
  const goalsMore = { label: fitness?.goals.kcal ? "Goals" : "Set goals", go: () => setGoalsOpen(true) };

  const content = (): ReactNode => {
    if (!fitness) return !error && <div className="skeleton" role="status" aria-label="Loading your fitness"><i /><i /><i /></div>;
    const { food, goals, weights } = fitness;

    const eatenCard = (of: string, add: boolean) => (
      <Card title={of === now ? "Eaten today" : dayName(of)} icon={<MealIcon />} more={goalsMore}>
        <Eaten total={totalOf(on(food, of))} goals={goals} />
        {add && !phone && foodLine(now)}
        {add && <MealTiles eaten={on(food, of)} onAdd={(m) => addFood(m, of)} />}
      </Card>
    );
    const foodLine = (of: string) => (
      <FoodLine own={own} line={line} onLine={setLine} onAdd={(items) => saveFood(items.map((f) => ({ ...f, id: newId(), day: of, meal: mealNow() })), true)} />
    );
    const showDay = (d: string) => { setDay(d); setView("food"); scroll.current?.scrollTo(0, 0); };

    if (view === "today") {
      const done = on(workouts, now);
      return (
        <div className={roomy ? "fitness-today roomy" : "fitness-today"}>
          <div className="fitness-stack">
            {eatenCard(now, true)}
            {roomy && <FoodDays fitness={fitness} onDay={showDay} />}
          </div>
          <div className="fitness-stack">
            <Card title="Workout" icon={<FitnessIcon />} more={{ label: "All", go: () => setView("workouts") }}>
              <WeekStrip workouts={workouts} />
              {done.length > 0 && <ul className="entries">{done.map((w) => <WorkoutRow key={w.id} workout={w} workouts={workouts} onOpen={openWorkout} />)}</ul>}
              <StartList routines={routines.slice(0, done.length ? 0 : 2)} onStart={start} />
            </Card>
            <WeightCard chart={roomy} weights={weights} onWeigh={(d, kg) => void weigh(d, kg)} />
          </div>
        </div>
      );
    }

    if (view === "workouts") {
      const mondays = [...new Set(workouts.map((w) => weekOf(w.day)))];
      const thisWeek = weekOf(now);
      const trained = real(workouts).length > 0;
      return (
        <>
          <section className="group">
            <div className="group-heading"><h2>{routines.length ? "Start a workout" : "Ready-made routines"}</h2><button className="heading-link" onClick={newRoutine}><PlusIcon />New routine</button></div>
            <RoutineTiles routines={routines} workouts={workouts} open={openRoutine} onStart={start} onEdit={(item) => setEditing({ type: "routine", item, isNew: false })} onEmpty={() => start(null)}
              onStarter={(s) => setEditing({ type: "routine", item: { ...s, id: newId() }, isNew: true })} />
          </section>
          <Split side={roomy && trained && <><WeekNumbers workouts={workouts} /><WorkoutWeeks workouts={workouts} /></>}>
            {mondays.slice(0, weeks).map((monday) => {
              const of = workouts.filter((w) => weekOf(w.day) === monday);
              const title = monday === thisWeek ? "This week" : monday === addDays(thisWeek, -7) ? "Last week"
                : `Week of ${toDate(monday).toLocaleDateString([], { day: "numeric", month: "short", year: monday.slice(0, 4) === now.slice(0, 4) ? undefined : "numeric" })}`;
              return (
                <section key={monday} className="group">
                  <div className="group-heading"><h2>{title}</h2><span className="day-total">{of.length} {of.length === 1 ? "workout" : "workouts"}</span></div>
                  <ul className="entries boxed">{of.map((w) => <WorkoutRow key={w.id} workout={w} workouts={workouts} active={editing?.type === "workout" && editing.item.id === w.id} onOpen={openWorkout} />)}</ul>
                </section>
              );
            })}
            {mondays.length > weeks && <button className="add-section" onClick={() => setWeeks(weeks + WEEKS)}>Show older workouts</button>}
            {!mondays.length && empty("No workouts yet", "Start one, and note your sets as you go. Next time you see what to beat.", <FitnessIcon />)}
          </Split>
        </>
      );
    }

    if (view === "food") {
      const eaten = on(food, day);
      return (
        <Split side={roomy && <>{eatenCard(day, false)}<FoodDays fitness={fitness} onDay={setDay} /></>}>
          {!phone && foodLine(day)}
          {!roomy && eatenCard(day, false)}
          <div className="meal-grid">
            {(Object.keys(MEALS) as Meal[]).map((m) => (
              <MealCard key={m} meal={m} items={eaten.filter((f) => f.meal === m).reverse()} active={editing?.type === "food" ? editing.item?.id : undefined} onAdd={() => addFood(m)}
                onOpen={(f) => setEditing({ type: "food", item: f, day: f.day, meal: f.meal, key: f.id })} />
            ))}
          </div>
          {!roomy && <FoodDays fitness={fitness} onDay={showDay} />}
        </Split>
      );
    }

    if (!isUsed(fitness)) return empty("Nothing to compare yet", "Log a workout, a meal or your weight. After a few days you see here what gets better.", <TrendIcon />);
    const { days } = PERIODS[period];
    const from = addDays(now, 1 - days);
    const trained = real(workouts).length > 0;
    return (
      <>
        <div className="segments periods" role="radiogroup" aria-label="Period">
          {(Object.keys(PERIODS) as Period[]).map((p) => <button key={p} role="radio" aria-checked={p === period} onClick={() => setPeriod(p)}>{PERIODS[p].name}</button>)}
        </div>
        {trained && <Numbers workouts={workouts} records={records} from={from} days={days} />}
        <div className={roomy ? "fitness-today roomy" : "fitness-today"}>
          <div className="fitness-stack">
            {trained ? <Exercises workouts={workouts} from={from} /> : <Card title="Your exercises" icon={<FitnessIcon />}><p className="money-empty">After your first workouts, you see here how each exercise gets better.</p></Card>}
            {trained && <TrainingDays workouts={workouts} />}
            {roomy && <FoodProgress fitness={fitness} from={from} days={days} onDay={showDay} />}
          </div>
          <div className="fitness-stack">
            {trained && <><NewBests records={records} from={from} /><Muscles workouts={workouts} from={from} /></>}
            <WeightCard chart weights={weights} since={from} onWeigh={(d, kg) => void weigh(d, kg)} />
            {!roomy && <FoodProgress fitness={fitness} from={from} days={days} onDay={showDay} />}
          </div>
        </div>
      </>
    );
  };

  const editor = editing && fitness && (editing.type === "workout" ? (
    <WorkoutEditor key={editing.item.id} start={editing.item} isNew={editing.isNew} workouts={workouts} routines={fitness.routines} habits={habits ?? []} onSave={saveWorkout} onClose={close} onSaveRoutine={keepRoutine}
      onRemove={workouts.some((w) => w.id === editing.item.id) ? () => removeItem("workouts", workouts.find((w) => w.id === editing.item.id)!) : undefined} />
  ) : editing.type === "routine" ? (
    <RoutineEditor key={editing.item.id} start={editing.item} isNew={editing.isNew} workouts={workouts} onClose={close} onSave={(r) => { close(); void saveRoutine(r); }}
      onRemove={editing.isNew ? undefined : () => void removeRoutine(editing.item)} />
  ) : (
    <FoodEditor key={editing.key} food={editing.item} day={editing.day} meal={editing.meal} eaten={fitness.food} onClose={close} onSave={(items) => saveFood(items, !editing.item)}
      onRemove={editing.item ? () => removeItem("food", editing.item!) : undefined} />
  ));
  // An open workout tries again by itself.
  const waiting = unsaved.filter((u) => !(editing?.type === "workout" && editing.item.id === u.id));
  const editorName = !editing ? "" : editing.type === "workout" ? "Workout" : editing.type === "routine" ? "Routine" : "Food";
  const firstDay = FIRST_FOOD_DAY();

  return (
    <main className={editor && !phone ? "tasks expenses fitness with-editor" : "tasks expenses fitness"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <div><h1>Fitness</h1></div>
          {view === "food" && (
            <div className="month-bar">
              <button className="icon-button" onClick={() => setDay(addDays(day, -1))} disabled={day <= firstDay} aria-label="Previous day"><BackIcon /></button>
              <button className="month-name" onClick={() => setDay(now)} title="Go to today" aria-live="polite">{dayName(day)}</button>
              <button className="icon-button" onClick={() => setDay(addDays(day, 1))} disabled={day >= now} aria-label="Next day"><ForwardIcon /></button>
            </div>
          )}
          <div className="header-tools"><button className="icon-button" {...settings.trigger} aria-label="Fitness settings"><MoreIcon /></button></div>
        </header>
        <div className="views" role="tablist" aria-label="Views">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} role="tab" aria-selected={v === view} aria-label={VIEWS[v].name} title={VIEWS[v].name} onClick={() => setView(v)}>{VIEWS[v].icon}<span>{VIEWS[v].name}</span></button>
          ))}
        </div>
        {waiting.length ? (
          <Banner error action={{ label: "Try again", icon: <RetryIcon />, run: () => void retry() }}>{waiting.length === 1 ? `${waiting[0].name} isn’t saved yet.` : `${waiting.length} things aren’t saved yet.`}</Banner>
        ) : error && (
          <Banner error action={fitness
            ? { label: "Dismiss", icon: <CloseIcon />, run: () => setError(null) }
            : { label: "Try again", icon: <RetryIcon />, run: load }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}><div className="tasks-inner">{content()}</div></div>
        {phone && fitness && view === "food" && <button className="add-button" onClick={() => addFood()} aria-label="Add food"><PlusIcon /></button>}
        {toast && (
          <div className="toast" role="status">
            <DoneIcon /> {toast.text}
            {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}><UndoIcon /> Undo</button>}
          </div>
        )}
      </div>
      {editor && (phone ? <Sheet key={editorName + ("key" in editing ? editing.key : editing.item.id)} label={editorName} onClose={close}>{editor}</Sheet>
        : <SidePanel label={editorName} onClose={close}>{editor}</SidePanel>)}
      {settings.anchor && (
        <Popover anchor={settings.anchor} label="Fitness settings" onClose={settings.close}>
          <div className="menu-items plain-menu">
            <button onClick={() => { settings.close(); setGoalsOpen(true); }}><TargetIcon /> Goals for a day</button>
            <button onClick={() => { settings.close(); newRoutine(); }}><RepeatIcon /> New routine</button>
          </div>
        </Popover>
      )}
      {goalsOpen && fitness && <Sheet label="Goals" onClose={() => setGoalsOpen(false)}><GoalsForm goals={fitness.goals} onClose={() => setGoalsOpen(false)} onSave={(goals) => { setGoalsOpen(false); void setGoals(goals); }} /></Sheet>}
    </main>
  );
}
