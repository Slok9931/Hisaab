import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import {
  AllIcon, CalendarIcon, CloseIcon, DoneIcon, EditIcon, FolderPlusIcon, ForwardIcon, HabitsIcon, LogoutIcon, MoreIcon,
  OptionsIcon, OverdueIcon, PlusIcon, RetryIcon, SearchIcon, SunIcon, TrashIcon, UndoIcon, UpcomingIcon,
} from "../components/Icons";
import { HabitCard, HabitRow } from "../components/habits/HabitCard";
import { HabitEditor } from "../components/habits/HabitEditor";
import { NotificationsItem } from "../components/NotificationsItem";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Calendar } from "../components/tasks/Calendar";
import { TaskEditor } from "../components/tasks/TaskEditor";
import { LaterRow, TaskRow, type TaskActions } from "../components/tasks/TaskRow";
import { SoundsItem } from "../components/SoundsItem";
import { Banner } from "../components/ui/Banner";
import { CategoryForm } from "../components/ui/CategoryForm";
import { CategoryIcon, COLOURS } from "../components/ui/CategoryIcon";
import { Columns, Split } from "../components/ui/Columns";
import { useConfirm } from "../components/ui/Confirm";
import { Ring } from "../components/ui/Ring";
import { SidePanel } from "../components/ui/SidePanel";
import { isPhone } from "../device";
import { blankHabit, forToday, IDEAS, isDone } from "../habits";
import { useHabits } from "../hooks/useHabits";
import { useRemoveTask } from "../hooks/useRemoveTask";
import { useRoomy } from "../hooks/useRoomy";
import { useTasks } from "../hooks/useTasks";
import { clearNotifications } from "../push";
import { addDays, blankTask, byUrgency, dayName, groupByDay, isOverdue, today, toDay, withoutLaterTimes } from "../tasks";
import type { Habit, HabitFields, SectionDetails, Task, TaskFields, TaskSection } from "../types";

const VIEWS = {
  today: { name: "Today", icon: <SunIcon /> },
  upcoming: { name: "Upcoming", icon: <UpcomingIcon /> },
  all: { name: "All", icon: <AllIcon /> },
  habits: { name: "Habits", icon: <HabitsIcon /> },
  calendar: { name: "Calendar", icon: <CalendarIcon /> },
  completed: { name: "Completed", icon: <DoneIcon /> },
};
type View = keyof typeof VIEWS;
const VIEW_KEY = "hisaab:tasks-view";
const UNDO_MS = 5000;
/** How many days ahead Upcoming shows the later times of repeating tasks. */
const DAYS_AHEAD = 7;
/** Of what is coming up, next to today. */
const NEXT_SHOWN = 6;

const savedView = () => {
  const saved = sessionStorage.getItem(VIEW_KEY);
  return saved && saved in VIEWS ? (saved as View) : "today";
};

/** The colour of the theme, or one that stays the same in every theme. */
const SECTION_COLOURS = ["accent", ...COLOURS];

function SectionHeading({ section, count, onAdd, onChange, onRemove }: {
  section: TaskSection;
  count: number;
  onAdd: () => void;
  onChange: (details: SectionDetails) => void;
  onRemove: () => void;
}) {
  const menu = usePopover();
  const [changing, setChanging] = useState(false);
  const { id: _id, ...details } = section;
  return (
    <div className="group-heading">
      <h2><CategoryIcon category={section} />{section.name} <small>{count}</small></h2>
      <button className="icon-button" onClick={onAdd} aria-label={`Add a task to ${section.name}`}><PlusIcon /></button>
      <button className="icon-button" {...menu.trigger} onClick={(e) => { setChanging(false); menu.trigger.onClick(e); }} aria-label={`Options for ${section.name}`}><MoreIcon /></button>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label={section.name} onClose={menu.close}>
          {changing ? (
            <CategoryForm start={details} what="section" maxLength={80} colours={SECTION_COLOURS} onSave={(d) => { menu.close(); onChange(d); }} />
          ) : (
            <div className="menu-items plain-menu">
              <span className="menu-title">{section.name}</span>
              <button onClick={() => setChanging(true)}><EditIcon /> Name, icon and colour</button>
              <button className="danger" onClick={() => { menu.close(); onRemove(); }}><TrashIcon /> Delete section</button>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

export function TasksPage({ openId, onLogout }: {
  openId: string | null;
  onLogout: () => void;
}) {
  const { list, error: tasksError, setError, load, save, add, change, remove } = useTasks();
  const habits = useHabits();
  const [view, setView] = useState<View>(savedView);
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<Partial<TaskFields> | null>(null);
  const [habitId, setHabitId] = useState<string | null>(null);
  const [newHabit, setNewHabit] = useState<HabitFields | null>(null);
  const [quick, setQuick] = useState("");
  const [undo, setUndo] = useState<Task | null>(null);
  const [filled, setFilled] = useState<{ text: string; undo: () => void } | null>(null);
  const settings = usePopover();
  const newSection = usePopover();
  const confirm = useConfirm();
  const removeTask = useRemoveTask(remove);
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const roomy = useRoomy(scroll);

  const sections = list?.sections ?? [];
  const tasks = useMemo(() => [...(list?.tasks ?? [])].sort(byUrgency), [list]);
  const open = tasks.filter((t) => !t.completed_at);
  const laterOn = (d: string) => open.filter((t) => t.later.includes(d));
  const edited = tasks.find((t) => t.id === editing);
  const now = today();
  const all = habits.habits ?? [];
  const todays = forToday(all);
  const habit = all.find((h) => h.id === habitId);
  const error = tasksError ?? habits.error;

  useEffect(() => sessionStorage.setItem(VIEW_KEY, view), [view]);

  // Opened from a reminder.
  const loaded = !!list;
  useEffect(() => {
    if (openId === "habits") {
      setQuery(null);
      setView("habits");
      location.replace("#tasks");
      return;
    }
    if (!openId || !loaded) return;
    setAdding(null);
    setEditing(openId);
    void clearNotifications(`task-${openId}`);
    location.replace("#tasks");
  }, [openId, loaded]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    if (!filled) return;
    const timer = setTimeout(() => setFilled(null), 2 * UNDO_MS);
    return () => clearTimeout(timer);
  }, [filled]);

  const actions = useMemo<TaskActions>(() => ({
    open: (task) => { setAdding(null); setHabitId(null); setNewHabit(null); setEditing(task.id); },
    change: (task, fields) => {
      if (fields.done !== undefined) setUndo(fields.done ? task : null);
      if (fields.done) void clearNotifications(`task-${task.id}`);
      void change(task.id, fields);
    },
    remove: async (task) => {
      if (!(await removeTask(task))) return false;
      setEditing((id) => (id === task.id ? null : id));
      return true;
    },
  }), [change, removeTask]);

  const close = () => { setEditing(null); setAdding(null); setHabitId(null); setNewHabit(null); };
  /** What a new task starts with, so that it appears where you are looking. */
  const preset: Partial<TaskFields> =
    view === "today" ? { due_date: now }
    : view === "upcoming" ? { due_date: addDays(now, 1) }
    : view === "calendar" ? { due_date: day }
    : {};
  const startAdding = (fields = preset) => { close(); setAdding(fields); };
  const openHabit = (id: string) => { close(); setHabitId(id); };
  const startHabit = (fields = blankHabit()) => { close(); setNewHabit(fields); };
  const mark = (h: Habit) => (d: string, count: number) => {
    if (d === now && count >= h.goal) void clearNotifications(`habit-${h.id}`);
    habits.mark(h.id, { [d]: count });
  };
  const fill = (h: Habit) => (marks: Record<string, number>) => {
    const before = Object.fromEntries(Object.keys(marks).map((d) => [d, h.marks[d] ?? 0]));
    const count = Object.keys(marks).length;
    habits.mark(h.id, marks);
    setUndo(null);
    setFilled({ text: `${count} ${count === 1 ? "day" : "days"} marked`, undo: () => habits.mark(h.id, before) });
  };
  const removeHabit = async (h: Habit) => {
    const text = `“${h.name}” and all its days will be gone for good.`;
    if (!(await confirm({ title: "Delete this habit?", text, action: "Delete" }))) return false;
    setHabitId(null);
    habits.remove(h.id);
    return true;
  };

  const addQuickly = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    if (!(await add({ title, ...preset }))) setQuick(title);
  };

  const removeSection = async (section: TaskSection) => {
    const text = "Its tasks are kept, without a section.";
    if (!(await confirm({ title: `Delete “${section.name}”?`, text, action: "Delete" }))) return;
    void save(() => api.tasks.removeSection(section.id));
  };
  const removeCompleted = async () => {
    const text = "All completed tasks will be gone for good.";
    if (!(await confirm({ title: "Clear completed tasks?", text, action: "Delete all" }))) return;
    setEditing(null);
    void save(() => api.tasks.removeCompleted());
  };
  const saveSection = (id: string | null, details: SectionDetails) => {
    newSection.close();
    void save(() => (id ? api.tasks.changeSection(id, details) : api.tasks.addSection(details)));
  };
  /** One that no section has yet, so that they differ without any effort. */
  const freeColour = COLOURS.find((colour) => !sections.some((s) => s.colour === colour)) ?? "accent";

  const rows = (items: Task[], showSection = true) => (
    <ul className="task-list">
      {items.map((task) => (
        <TaskRow key={task.id} task={task} active={task.id === editing} actions={actions}
          section={showSection ? sections.find((s) => s.id === task.section_id) : undefined} />
      ))}
    </ul>
  );
  const group = (title: string, items: Task[], icon?: ReactNode, className = "", later: Task[] = []) => items.length + later.length > 0 && (
    <section key={title} className={`group ${className}`}>
      <div className="group-heading"><h2>{icon}{title} <small>{items.length + later.length}</small></h2></div>
      {items.length > 0 && rows(items)}
      {later.length > 0 && <ul className="task-list">{later.map((t) => <LaterRow key={t.id} task={t} onOpen={actions.open} />)}</ul>}
    </section>
  );
  const empty = (title: string, text: string, icon = VIEWS[view].icon) => (
    <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p></div>
  );

  const habitGroup = todays.length > 0 && (
    <section className="group">
      <div className="group-heading"><h2><HabitsIcon />Habits <small>{todays.filter((h) => isDone(h, now)).length} of {todays.length}</small></h2>
        <button className="heading-link" onClick={() => setView("habits")}>All<ForwardIcon /></button></div>
      <ul className="habit-rows">{todays.map((h) => <HabitRow key={h.id} habit={h} onMark={mark(h)} onOpen={() => openHabit(h.id)} />)}</ul>
    </section>
  );

  const content = (): ReactNode => {
    if (query !== null) {
      const words = query.trim().toLowerCase();
      if (!words) return empty("Search your tasks", "Looks in names, notes and steps.", <SearchIcon />);
      const found = tasks.filter((t) =>
        [t.title, t.notes, ...t.steps.map((s) => s.text)].join("\n").toLowerCase().includes(words));
      if (!found.length) return empty("Nothing found", "Try another word.", <SearchIcon />);
      return <Columns roomy={roomy}>{group("Open", found.filter((t) => !t.completed_at))}{group("Completed", found.filter((t) => t.completed_at))}</Columns>;
    }
    if (view === "habits") {
      if (!habits.habits) return !error && <div className="skeleton" role="status" aria-label="Loading your habits"><i /><i /><i /></div>;
      if (!all.length) {
        return (
          <>
            {empty("What do you want to do regularly?", "Mark it each day, and see how long you keep it up. A missed day is only a gap.")}
            <div className="habit-ideas">
              {IDEAS.map((idea) => <button key={idea.name} className={`choice c-${idea.colour}`} onClick={() => startHabit(idea)}><CategoryIcon category={idea} />{idea.name}</button>)}
            </div>
          </>
        );
      }
      return <ul className="habit-grid">{all.map((h) => <HabitCard key={h.id} habit={h} active={h.id === habitId} onMark={mark(h)} onOpen={() => openHabit(h.id)} />)}</ul>;
    }
    if (view === "today") {
      const late = open.filter((t) => t.due_date && t.due_date < now);
      const due = open.filter((t) => t.due_date === now);
      const main = late.length || due.length
        ? <>{group("Overdue", late, <OverdueIcon />, "late")}{group("Today", due, <SunIcon />)}{habitGroup}</>
        : habitGroup || empty("Nothing due today", "Add something, or look at what's coming up.");
      const next = withoutLaterTimes(open).filter((t) => t.due_date && t.due_date > now).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
      const finished = tasks.filter((t) => t.completed_at && toDay(new Date(t.completed_at)) === now);
      // What you ticked off doesn't just disappear.
      if (!roomy) return <>{main}{group("Done today", finished, <DoneIcon />)}</>;
      const side = (next.length > 0 || finished.length > 0) && (
        <>
          {next.length > 0 && (
            <section className="group">
              <div className="group-heading"><h2><UpcomingIcon />Coming up <small>{next.length}</small></h2>
                <button className="heading-link" onClick={() => setView("upcoming")}>All<ForwardIcon /></button></div>
              {rows(next.slice(0, NEXT_SHOWN))}
            </section>
          )}
          {group("Done today", finished, <DoneIcon />)}
        </>
      );
      return <Split side={side}>{main}</Split>;
    }
    if (view === "upcoming") {
      const coming = open.filter((t) => t.due_date && t.due_date > now);
      if (!coming.length) return empty("Nothing coming up", "Tasks with a later date appear here.");
      const byDay = groupByDay(coming, (t) => t.due_date!);
      const soon = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(now, i + 1)).filter((d) => laterOn(d).length);
      const days = [...new Set([...byDay.keys(), ...soon])].sort();
      return <Columns roomy={roomy}>{days.map((d) => group(dayName(d), byDay.get(d) ?? [], undefined, "", soon.includes(d) ? laterOn(d) : []))}</Columns>;
    }
    if (view === "completed") {
      const closed = tasks.filter((t) => t.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
      if (!closed.length) return empty("Nothing completed yet", "Finished tasks are kept here. You can reopen them.");
      return (
        <>
          <Columns roomy={roomy}>{[...groupByDay(closed, (t) => toDay(new Date(t.completed_at!)))].map(([d, items]) => group(dayName(d), items))}</Columns>
          <button className="add-section danger" onClick={() => void removeCompleted()}><TrashIcon /> Delete all completed</button>
        </>
      );
    }
    if (view === "calendar") {
      const due = tasks.filter((t) => t.due_date === day);
      const month = <Calendar tasks={tasks} day={day} onDay={setDay} onOpen={actions.open} />;
      const chosen = group(dayName(day), due, undefined, "", laterOn(day)) || <p className="day-empty">Nothing due {dayName(day).toLowerCase().replace(/^(?!today|tomorrow|yesterday)/, "on ")}</p>;
      return <Split side={roomy && chosen}>{month}{!roomy && chosen}</Split>;
    }
    const listed = withoutLaterTimes(open);
    const loose = listed.filter((t) => !t.section_id);
    return (
      <>
        <Columns roomy={roomy}>
          {loose.length > 0 && (sections.length ? group("No section", loose) : <section className="group">{rows(loose)}</section>)}
          {!open.length && !sections.length && empty("No open tasks", "Add your first one, and sort them into sections if you like.")}
          {sections.map((s) => {
            const items = listed.filter((t) => t.section_id === s.id);
            return (
              <section key={s.id} className="group">
                <SectionHeading section={s} count={items.length} onAdd={() => startAdding({ section_id: s.id })}
                  onChange={(details) => saveSection(s.id, details)} onRemove={() => void removeSection(s)} />
                {items.length ? rows(items, false) : <p className="day-empty">No open tasks</p>}
              </section>
            );
          })}
        </Columns>
        <button className="add-section" {...newSection.trigger}><FolderPlusIcon /> Add section</button>
        {newSection.anchor && (
          <Popover anchor={newSection.anchor} label="New section" onClose={newSection.close}>
            <CategoryForm start={{ name: "", icon: "folder", colour: freeColour }} what="section" maxLength={80} colours={SECTION_COLOURS}
              onSave={(details) => saveSection(null, details)} />
          </Popover>
        )}
      </>
    );
  };

  const dueToday = open.filter((t) => t.due_date && t.due_date <= now).length;
  const doneToday = tasks.filter((t) => t.completed_at && toDay(new Date(t.completed_at)) === now).length;
  const habitsDone = todays.filter((h) => isDone(h, now)).length;
  /** Everything Today shows: its tasks, with what was overdue, and its habits. */
  const everything = { done: doneToday + habitsDone, total: doneToday + dueToday + todays.length };
  const editor = edited ? (
    <TaskEditor key={edited.id} task={edited} start={fieldsOf(edited)} sections={sections} onClose={close} onProblem={setError}
      onSave={(fields) => void change(edited.id, fields)}
      onRemove={() => actions.remove(edited)}
      onToggle={() => { actions.change(edited, { done: !edited.completed_at }); close(); }} />
  ) : adding ? (
    <TaskEditor key="new" task={null} start={blankTask(adding)} sections={sections} onClose={close} onProblem={setError}
      onSave={(fields) => void add(fields)} />
  ) : habit ? (
    <HabitEditor key={habit.id} habit={habit} start={habitFieldsOf(habit)} onClose={close} onProblem={setError}
      onSave={(fields) => habits.change(habit.id, fields)} onMark={mark(habit)} onFill={fill(habit)} onRemove={() => removeHabit(habit)} />
  ) : newHabit ? (
    <HabitEditor key="new-habit" habit={null} start={newHabit} onClose={close} onProblem={setError} onSave={(fields, marks) => habits.add({ ...newHabit, ...fields }, marks)} />
  ) : null;
  const editorName = edited ? "Edit task" : adding ? "New task" : habit ? "Edit habit" : "New habit";

  return (
    <main className={editor && !phone ? "tasks with-editor" : "tasks"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <div>
            <h1>{query !== null ? "Search" : VIEWS[view].name}</h1>
            {query === null && view === "today" && (
              <p>{new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" })}</p>
            )}
          </div>
          {query === null && view === "today" && list && everything.done > 0 && (
            <span className="progress"><Ring {...everything} size={22} /><span>{everything.done} of {everything.total}<i> done</i></span></span>
          )}
          {query === null && view === "habits" && todays.length > 0 && (
            <span className="progress"><Ring done={habitsDone} total={todays.length} size={22} /><span>{habitsDone} of {todays.length}<i> today</i></span></span>
          )}
          <div className="header-tools">
            {!phone && query === null && view === "habits" && all.length > 0 && <button className="pill new-note" onClick={() => startHabit()}><PlusIcon /><span>New habit</span></button>}
            <button className="icon-button" aria-label={query === null ? "Search tasks" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>
              {query === null ? <SearchIcon /> : <CloseIcon />}
            </button>
            <button className="icon-button" {...settings.trigger} aria-label="Task settings"><MoreIcon /></button>
          </div>
        </header>
        {query !== null ? (
          <div className="task-search">
            <SearchIcon />
            <input type="search" autoFocus value={query} placeholder="Search tasks" aria-label="Search tasks"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
          </div>
        ) : (
          <div className="views" role="tablist" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={v === view} aria-label={VIEWS[v].name} title={VIEWS[v].name} onClick={() => setView(v)}>
                {VIEWS[v].icon}<span>{VIEWS[v].name}</span>
                {v === "today" && dueToday > 0 && <small className={open.some(isOverdue) ? "late" : ""}>{dueToday}</small>}
              </button>
            ))}
          </div>
        )}
        {error && (
          <Banner error action={list
            ? { label: "Dismiss", icon: <CloseIcon />, run: () => { setError(null); habits.setError(null); } }
            : { label: "Try again", icon: <RetryIcon />, run: () => { load(); habits.load(); } }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}>
          <div className="tasks-inner">
            {!phone && query === null && view !== "completed" && view !== "habits" && (
              <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void addQuickly(); }}>
                <PlusIcon />
                <input value={quick} maxLength={500} placeholder={`Add a task${preset.due_date ? ` for ${dayName(preset.due_date).replace(/^T/, "t")}` : ""}`}
                  aria-label="Add a task" onChange={(e) => setQuick(e.target.value)} />
                <button type="button" className="icon-button" aria-label="More options" title="More options"
                  onClick={() => { startAdding({ ...preset, title: quick }); setQuick(""); }}><OptionsIcon /></button>
                {quick.trim() && <button type="submit" className="pill">Add</button>}
              </form>
            )}
            {list || view === "habits" ? content() : !error && <div className="skeleton" role="status" aria-label="Loading your tasks"><i /><i /><i /></div>}
          </div>
        </div>
        {phone && query === null && view !== "completed" && (
          <button className="add-button" onClick={() => (view === "habits" ? startHabit() : startAdding())} aria-label={view === "habits" ? "New habit" : "Add a task"}><PlusIcon /></button>
        )}
        {filled && !undo && (
          <div className="toast" role="status">
            <DoneIcon /> {filled.text}
            <button onClick={() => { filled.undo(); setFilled(null); }}><UndoIcon /> Undo</button>
          </div>
        )}
        {undo && (
          <div className="toast" role="status">
            <DoneIcon /> Task completed
            <button onClick={() => { void change(undo.id, { done: false }); setUndo(null); }}><UndoIcon /> Undo</button>
          </div>
        )}
      </div>
      {editor && (phone
        ? <Sheet label={editorName} onClose={close}>{editor}</Sheet>
        : <SidePanel label={editorName} onClose={close}>{editor}</SidePanel>)}
      {settings.anchor && (
        <Popover anchor={settings.anchor} label="Task settings" onClose={settings.close}>
          <div className="menu-items plain-menu">
            <NotificationsItem onProblem={setError} />
            <SoundsItem />
            <button className="mobile-only" onClick={onLogout}><LogoutIcon /> Sign out</button>
          </div>
        </Popover>
      )}
    </main>
  );
}

const fieldsOf = ({ id: _id, series: _series, later: _later, created_at: _created, completed_at: _completed, ...fields }: Task): TaskFields => fields;
const habitFieldsOf = ({ id: _id, started: _started, marks: _marks, ...fields }: Habit): HabitFields => fields;
