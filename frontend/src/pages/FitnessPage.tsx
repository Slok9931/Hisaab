import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eaten, ExerciseProgress, FoodDays, GoalsForm, WeekStrip, WeightCard, WorkoutRow, WorkoutWeeks } from "../components/fitness/cards";
import { FoodEditor, FoodLine } from "../components/fitness/FoodEditor";
import { RoutineEditor } from "../components/fitness/RoutineEditor";
import { WorkoutEditor } from "../components/fitness/WorkoutEditor";
import { Card } from "../components/expenses/Overview";
import {
  BackIcon, CloseIcon, DoneIcon, EditIcon, FitnessIcon, ForwardIcon, MealIcon, MoreIcon, PlayIcon, PlusIcon, RepeatIcon, RetryIcon, SunIcon, TargetIcon, TrendIcon,
  UndoIcon,
} from "../components/Icons";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { Columns, Split } from "../components/ui/Columns";
import { useConfirm } from "../components/ui/Confirm";
import { SidePanel } from "../components/ui/SidePanel";
import { isPhone } from "../device";
import {
  byTurn, FIRST_FOOD_DAY, inWeek, MEALS, mealNow, newId, number, on, ownFoods, quantityName, real, same, startFrom, STARTERS, totalOf,
} from "../fitness";
import { useFitness } from "../hooks/useFitness";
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

/** To start with one of your routines, or with nothing. */
function StartList({ routines, onStart }: { routines: Routine[]; onStart: (routine: Routine | null) => void }) {
  return (
    <div className="options start-list">
      {routines.map((r) => (
        <button key={r.id} type="button" onClick={() => onStart(r)}><FitnessIcon /><span><strong>{r.name}</strong><small>{r.exercises.map((e) => e.name).join(", ")}</small></span><ForwardIcon /></button>
      ))}
      <button type="button" onClick={() => onStart(null)}><PlusIcon /><span><strong>{routines.length ? "Something else" : "Empty workout"}</strong><small>Add exercises as you go</small></span><ForwardIcon /></button>
    </div>
  );
}

/** Workouts, food and body weight. */
export function FitnessPage({ part }: { part: string | null }) {
  const { fitness, error, setError, load, putWorkout, putRoutine, putFood, remove, weigh, setGoals } = useFitness();
  const [view, setView] = useState<View>(() => viewNamed(part) ?? viewNamed(sessionStorage.getItem(VIEW_KEY)) ?? "today");
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [line, setLine] = useState("");
  const [weeks, setWeeks] = useState(WEEKS);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  /** Didn't get to the server, and its editor is closed. */
  const [unsaved, setUnsaved] = useState<Workout | null>(null);
  const starting = usePopover();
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
  const own = useMemo(() => ownFoods(fitness?.food ?? []), [fitness]);
  const routines = useMemo(() => byTurn(fitness?.routines ?? [], workouts), [fitness, workouts]);
  const close = () => setEditing(null);
  const now = today();

  const start = (routine: Routine | null) => { starting.close(); setEditing({ type: "workout", item: startFrom(routine, now), isNew: true }); };
  const openWorkout = (item: Workout) => setEditing({ type: "workout", item, isNew: false });
  const newRoutine = () => setEditing({ type: "routine", item: { id: newId(), name: "", exercises: [] }, isNew: true });
  const addFood = (meal: Meal = mealNow(), on_ = day) => setEditing({ type: "food", item: null, day: on_, meal, key: newId() });
  const saveFood = (items: Food[], isNew: boolean) => {
    close();
    void putFood(items);
    if (isNew) setToast({ text: `Added ${number(totalOf(items).kcal, 0)} kcal to ${MEALS[items[0].meal].toLowerCase()}`, undo: () => void remove("food", items.map((f) => f.id)) });
  };
  const saveWorkout = async (item: Workout) => {
    const saved = await putWorkout(item);
    setUnsaved((old) => (saved ? (old?.id === item.id ? null : old) : item));
    return saved;
  };
  /** At once, and with a way back. */
  const removeItem = (kind: "workouts" | "food", item: Workout | Food) => {
    close();
    void remove(kind, [item.id]);
    setToast({ text: `Deleted ${item.name}`, undo: () => void (kind === "food" ? putFood([item as Food]) : putWorkout(item as Workout)) });
  };
  const removeRoutine = async (routine: Routine) => {
    if (!(await confirm({ title: `Delete “${routine.name}”?`, text: "Workouts you did with it are kept.", action: "Delete" }))) return;
    close();
    void remove("routines", [routine.id]);
  };
  const keepRoutine = (workout: Workout) => {
    const old = fitness?.routines.find((r) => same(r.name, workout.name));
    void putRoutine({
      id: old?.id ?? newId(), name: workout.name.trim() || "Workout",
      exercises: workout.exercises.map(({ name, kind, sets }) => ({ name, kind, sets: Math.min(Math.max(sets.length, 1), 20) })),
    });
    setToast({ text: old ? `Updated the routine ${old.name}` : `${workout.name} is a routine now` });
  };

  const empty = (title: string, text: string, icon: ReactNode) => <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p></div>;
  const starters = (
    <div className="habit-ideas">
      {STARTERS.map((s) => <button key={s.name} className="choice" onClick={() => setEditing({ type: "routine", item: { ...s, id: newId() }, isNew: true })}><FitnessIcon />{s.name}</button>)}
    </div>
  );
  const goalsMore = { label: fitness?.goals.kcal ? "Goals" : "Set goals", go: () => setGoalsOpen(true) };

  const content = (): ReactNode => {
    if (!fitness) return !error && <div className="skeleton" role="status" aria-label="Loading your fitness"><i /><i /><i /></div>;
    const { food, goals, weights } = fitness;

    if (view === "today") {
      const done = on(workouts, now);
      const eaten = on(food, now);
      const week = inWeek(workouts, weekOf(now)).length;
      return (
        <Columns roomy={roomy}>
          <div className="fitness-stack">
            <Card title="Workout" icon={<FitnessIcon />} more={{ label: "All", go: () => setView("workouts") }}>
              <WeekStrip workouts={workouts} />
              {done.length > 0 && <ul className="entries">{done.map((w) => <WorkoutRow key={w.id} workout={w} workouts={workouts} onOpen={openWorkout} />)}</ul>}
              {!done.length && <p className="compare">{week ? `${week} ${week === 1 ? "workout" : "workouts"} so far this week` : "What is it today?"}</p>}
              <StartList routines={routines.slice(0, done.length ? 0 : 3)} onStart={start} />
            </Card>
          </div>
          <div className="fitness-stack">
            <Card title="Eaten today" icon={<MealIcon />} more={goalsMore}>
              <Eaten total={totalOf(eaten)} goals={goals} />
              <div className="meal-buttons">
                {(Object.keys(MEALS) as Meal[]).map((m) => {
                  const kcal = totalOf(eaten.filter((f) => f.meal === m)).kcal;
                  return <button key={m} onClick={() => addFood(m, now)} aria-label={`Add to ${MEALS[m].toLowerCase()}`}><strong>{MEALS[m]}</strong><small>{kcal ? `${number(kcal, 0)} kcal` : "Add"}</small><PlusIcon /></button>;
                })}
              </div>
            </Card>
            <WeightCard weights={weights} onWeigh={(d, kg) => void weigh(d, kg)} />
          </div>
        </Columns>
      );
    }

    if (view === "workouts") {
      const routinesCard = (
        <Card title="Routines" icon={<RepeatIcon />} more={{ label: "New", go: newRoutine }}>
          {routines.length ? (
            <ul className="entries routine-entries">
              {routines.map((r) => (
                <li key={r.id}>
                  <button className="entry" onClick={() => start(r)} aria-label={`Start ${r.name}`}><span className="category-icon c-violet"><PlayIcon /></span><span className="entry-text"><strong>{r.name}</strong><small>{r.exercises.map((e) => e.name).join(", ")}</small></span></button>
                  <button className="icon-button" aria-label={`Edit ${r.name}`} title="Edit" onClick={() => setEditing({ type: "routine", item: r, isNew: false })}><EditIcon /></button>
                </li>
              ))}
            </ul>
          ) : <><p className="money-empty">Exercises you do together. Begin with one of these, and change it as you like.</p>{starters}</>}
        </Card>
      );
      const mondays = [...new Set(workouts.map((w) => weekOf(w.day)))];
      const thisWeek = weekOf(now);
      return (
        <Split side={roomy && <>{routinesCard}{real(workouts).length > 0 && <WorkoutWeeks workouts={workouts} />}</>}>
          {!roomy && <div className="routines-first">{routinesCard}</div>}
          <button className="primary-button start-button" {...starting.trigger}><PlayIcon />Start a workout</button>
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
      );
    }

    if (view === "food") {
      const eaten = on(food, day);
      const summary = <Card title={day === now ? "Eaten today" : dayName(day)} icon={<MealIcon />} more={goalsMore}><Eaten total={totalOf(eaten)} goals={goals} /></Card>;
      return (
        <Split side={roomy && <>{summary}<FoodDays fitness={fitness} onDay={setDay} /></>}>
          {!phone && <FoodLine own={own} line={line} onLine={setLine} onAdd={(items) => saveFood(items.map((f) => ({ ...f, id: newId(), day, meal: mealNow() })), true)} />}
          {!roomy && <div className="routines-first">{summary}</div>}
          {(Object.keys(MEALS) as Meal[]).map((m) => {
            const items = eaten.filter((f) => f.meal === m).reverse();
            return (
              <section key={m} className="group meal">
                <div className="group-heading">
                  <h2>{MEALS[m]}</h2>
                  {items.length > 0 && <span className="day-total">{number(totalOf(items).kcal, 0)} kcal</span>}
                  <button className="icon-button" aria-label={`Add to ${MEALS[m].toLowerCase()}`} title="Add" onClick={() => addFood(m)}><PlusIcon /></button>
                </div>
                {items.length > 0 && (
                  <ul className="entries boxed">
                    {items.map((f) => (
                      <li key={f.id}>
                        <button className={editing?.type === "food" && editing.item?.id === f.id ? "entry active" : "entry"} onClick={() => setEditing({ type: "food", item: f, day: f.day, meal: f.meal, key: f.id })}>
                          <span className="entry-text"><strong>{f.name}</strong><small>{[quantityName(f), f.protein && `${number(f.protein)} g protein`].filter(Boolean).join(" · ")}</small></span>
                          <span className="entry-amount">{number(f.kcal, 0)} kcal</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {!roomy && <FoodDays fitness={fitness} onDay={(d) => { setDay(d); scroll.current?.scrollTo(0, 0); }} />}
        </Split>
      );
    }

    const trained = real(workouts).length > 0;
    return (
      <Columns roomy={roomy}>
        <div className="fitness-stack">
          {trained ? <ExerciseProgress workouts={workouts} /> : <Card title="Your exercises" icon={<FitnessIcon />}><p className="money-empty">After your first workouts, you see here how each exercise gets better.</p></Card>}
          {trained && <WorkoutWeeks workouts={workouts} />}
        </div>
        <div className="fitness-stack">
          <WeightCard chart weights={weights} onWeigh={(d, kg) => void weigh(d, kg)} />
          <FoodDays fitness={fitness} onDay={(d) => { setDay(d); setView("food"); }} />
        </div>
      </Columns>
    );
  };

  const editor = editing && fitness && (editing.type === "workout" ? (
    <WorkoutEditor key={editing.item.id} start={editing.item} isNew={editing.isNew} workouts={workouts} onSave={saveWorkout} onClose={close} onSaveRoutine={keepRoutine}
      onRemove={workouts.some((w) => w.id === editing.item.id) ? () => removeItem("workouts", workouts.find((w) => w.id === editing.item.id)!) : undefined} />
  ) : editing.type === "routine" ? (
    <RoutineEditor key={editing.item.id} start={editing.item} isNew={editing.isNew} workouts={workouts} onClose={close} onSave={(r) => { close(); void putRoutine(r); }}
      onRemove={editing.isNew ? undefined : () => void removeRoutine(editing.item)} />
  ) : (
    <FoodEditor key={editing.key} food={editing.item} day={editing.day} meal={editing.meal} eaten={fitness.food} onClose={close} onSave={(items) => saveFood(items, !editing.item)}
      onRemove={editing.item ? () => removeItem("food", editing.item!) : undefined} />
  ));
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
        {unsaved && !(editing?.type === "workout" && editing.item.id === unsaved.id) ? (
          <Banner error action={{ label: "Try again", icon: <RetryIcon />, run: () => void saveWorkout(unsaved) }}>{unsaved.name} isn’t saved yet.</Banner>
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
      {starting.anchor && (
        <Popover anchor={starting.anchor} label="Start a workout" onClose={starting.close}><div className="picker"><StartList routines={routines} onStart={start} /></div></Popover>
      )}
      {settings.anchor && (
        <Popover anchor={settings.anchor} label="Fitness settings" onClose={settings.close}>
          <div className="menu-items plain-menu">
            <button onClick={() => { settings.close(); setGoalsOpen(true); }}><TargetIcon /> Goals for a day</button>
            <button onClick={() => { settings.close(); newRoutine(); }}><RepeatIcon /> New routine</button>
          </div>
        </Popover>
      )}
      {goalsOpen && fitness && <Sheet label="Goals" onClose={() => setGoalsOpen(false)}><GoalsForm goals={fitness.goals} onSave={(goals) => { setGoalsOpen(false); void setGoals(goals); }} /></Sheet>}
    </main>
  );
}
