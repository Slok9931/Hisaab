import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { CloseIcon, MoreIcon, PlusIcon, SearchIcon } from "../components/Icons";
import { NotificationsItem } from "../components/NotificationsItem";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Calendar } from "../components/tasks/Calendar";
import { TaskEditor } from "../components/tasks/TaskEditor";
import { TaskRow, type TaskActions } from "../components/tasks/TaskRow";
import { isPhone } from "../device";
import { useTasks } from "../hooks/useTasks";
import { clearNotifications } from "../push";
import { addDays, blankTask, byUrgency, dayName, groupByDay, isOverdue, today, toDay } from "../tasks";
import type { Task, TaskFields, TaskSection } from "../types";

const VIEWS = { today: "Today", upcoming: "Upcoming", all: "All", calendar: "Calendar", completed: "Completed" };
type View = keyof typeof VIEWS;
const VIEW_KEY = "hisaab:tasks-view";
const UNDO_MS = 5000;

const savedView = () => {
  const saved = sessionStorage.getItem(VIEW_KEY);
  return saved && saved in VIEWS ? (saved as View) : "today";
};

/** Adds or renames a section in place. */
function SectionForm({ name = "", onSave, onCancel }: {
  name?: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(name);
  return (
    <form className="section-form" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSave(value.trim()); }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      <input value={value} maxLength={80} autoFocus placeholder="Section name, such as Work" aria-label="Section name"
        onChange={(e) => setValue(e.target.value)} />
      <button type="submit" className="text-button" disabled={!value.trim()}>Save</button>
      <button type="button" className="text-button quiet" onClick={onCancel}>Cancel</button>
    </form>
  );
}

function SectionHeading({ section, count, onAdd, onRename, onRemove }: {
  section: TaskSection;
  count: number;
  onAdd: () => void;
  onRename: () => void;
  onRemove: () => void;
}) {
  const menu = usePopover();
  return (
    <div className="group-heading">
      <h2>{section.name} <small>{count}</small></h2>
      <button className="icon-button" onClick={onAdd} aria-label={`Add a task to ${section.name}`}><PlusIcon /></button>
      <button className="icon-button" {...menu.trigger} aria-label={`Options for ${section.name}`}><MoreIcon /></button>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label={section.name} onClose={menu.close}>
          <div className="menu-items plain-menu">
            <span>{section.name}</span>
            <button onClick={() => { menu.close(); onRename(); }}>Rename</button>
            <button className="danger" onClick={() => { menu.close(); onRemove(); }}>Delete section</button>
          </div>
        </Popover>
      )}
    </div>
  );
}

export function TasksPage({ openId, onSignedOut, onLogout }: {
  openId: string | null;
  onSignedOut: () => void;
  onLogout: () => void;
}) {
  const { list, error, setError, load, save, add, change, remove } = useTasks(onSignedOut);
  const [view, setView] = useState<View>(savedView);
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<Partial<TaskFields> | null>(null);
  const [quick, setQuick] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [undo, setUndo] = useState<Task | null>(null);
  const settings = usePopover();
  const phone = isPhone();
  const tabs = useRef<HTMLDivElement>(null);

  const sections = list?.sections ?? [];
  const tasks = useMemo(() => [...(list?.tasks ?? [])].sort(byUrgency), [list]);
  const open = tasks.filter((t) => !t.completed_at);
  const edited = tasks.find((t) => t.id === editing);
  const now = today();

  useEffect(() => sessionStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => {
    tabs.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [view]);

  // Opened from a reminder.
  const loaded = !!list;
  useEffect(() => {
    if (!openId || !loaded) return;
    setAdding(null);
    setEditing(openId);
    void clearNotifications(openId);
    location.replace("#tasks");
  }, [openId, loaded]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const actions = useMemo<TaskActions>(() => ({
    open: (task) => { setAdding(null); setEditing(task.id); },
    change: (task, fields) => {
      if (fields.done !== undefined) setUndo(fields.done ? task : null);
      if (fields.done) void clearNotifications(task.id);
      void change(task.id, fields);
    },
    remove: (task) => {
      if (!confirm(`Delete “${task.title}”? This can't be undone.`)) return false;
      setEditing((id) => (id === task.id ? null : id));
      void remove(task.id);
      return true;
    },
  }), [change, remove]);

  /** What a new task starts with, so that it appears where you are looking. */
  const preset: Partial<TaskFields> =
    view === "today" ? { due_date: now }
    : view === "upcoming" ? { due_date: addDays(now, 1) }
    : view === "calendar" ? { due_date: day }
    : {};
  const startAdding = (fields = preset) => { setEditing(null); setAdding(fields); };

  const addQuickly = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    if (!(await add({ title, ...preset }))) setQuick(title);
  };

  const removeSection = (section: TaskSection) => {
    if (!confirm(`Delete the section “${section.name}”? Its tasks are kept.`)) return;
    void save(() => api.tasks.removeSection(section.id));
  };
  const saveSection = useCallback((id: string | null, name: string) => {
    setNaming(null);
    void save(() => 
      id ? api.tasks.renameSection(id, name) : api.tasks.addSection(name));
  }, [save]);

  const rows = (items: Task[], showSection = true) => (
    <ul className="task-list">
      {items.map((task) => (
        <TaskRow key={task.id} task={task} active={task.id === editing} actions={actions}
          section={showSection ? sections.find((s) => s.id === task.section_id)?.name : undefined} />
      ))}
    </ul>
  );
  const group = (title: string, items: Task[], className = "") => items.length > 0 && (
    <section key={title} className={`group ${className}`}>
      <div className="group-heading"><h2>{title} <small>{items.length}</small></h2></div>
      {rows(items)}
    </section>
  );
  const empty = (title: string, text: string) => (
    <div className="empty-tasks"><h2>{title}</h2><p>{text}</p></div>
  );

  const content = (): ReactNode => {
    if (query !== null) {
      const words = query.trim().toLowerCase();
      if (!words) return empty("Search your tasks", "Looks in names, notes and steps.");
      const found = tasks.filter((t) =>
        [t.title, t.notes, ...t.steps.map((s) => s.text)].join("\n").toLowerCase().includes(words));
      if (!found.length) return empty("Nothing found", "Try another word.");
      return <>{group("Open", found.filter((t) => !t.completed_at))}{group("Completed", found.filter((t) => t.completed_at))}</>;
    }
    if (view === "today") {
      const late = open.filter((t) => t.due_date && t.due_date < now);
      const due = open.filter((t) => t.due_date === now);
      if (!late.length && !due.length) return empty("Nothing due today", "Add something, or look at what's coming up.");
      return <>{group("Overdue", late, "late")}{group("Today", due)}</>;
    }
    if (view === "upcoming") {
      const coming = open.filter((t) => t.due_date && t.due_date > now);
      if (!coming.length) return empty("Nothing coming up", "Tasks with a later date appear here.");
      return [...groupByDay(coming, (t) => t.due_date!)].map(([d, items]) => group(dayName(d), items));
    }
    if (view === "completed") {
      const closed = tasks.filter((t) => t.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
      if (!closed.length) return empty("Nothing completed yet", "Finished tasks are kept here. You can reopen them.");
      return (
        <>
          {[...groupByDay(closed, (t) => toDay(new Date(t.completed_at!)))].map(([d, items]) => group(dayName(d), items))}
          <button className="text-button danger clear-completed" onClick={() => {
            if (confirm("Delete all completed tasks? This can't be undone.")) {
              setEditing(null);
              void save(() => api.tasks.removeCompleted());
            }
          }}>Delete all completed</button>
        </>
      );
    }
    if (view === "calendar") {
      const due = tasks.filter((t) => t.due_date === day);
      return (
        <>
          <Calendar tasks={tasks} day={day} onDay={setDay} onOpen={actions.open} />
          {group(dayName(day), due) || <p className="day-empty">Nothing due {dayName(day).toLowerCase().replace(/^(?!today|tomorrow|yesterday)/, "on ")}</p>}
        </>
      );
    }
    const loose = open.filter((t) => !t.section_id);
    return (
      <>
        {loose.length > 0 && (sections.length ? group("No section", loose) : <section className="group">{rows(loose)}</section>)}
        {!open.length && !sections.length && empty("No open tasks", "Add your first one, and sort them into sections if you like.")}
        {sections.map((s) => {
          const items = open.filter((t) => t.section_id === s.id);
          return (
            <section key={s.id} className="group">
              {naming === s.id ? (
                <SectionForm name={s.name} onSave={(name) => saveSection(s.id, name)} onCancel={() => setNaming(null)} />
              ) : (
                <SectionHeading section={s} count={items.length} onAdd={() => startAdding({ section_id: s.id })}
                  onRename={() => setNaming(s.id)} onRemove={() => removeSection(s)} />
              )}
              {items.length ? rows(items, false) : <p className="day-empty">No open tasks</p>}
            </section>
          );
        })}
        {naming === "new"
          ? <SectionForm onSave={(name) => saveSection(null, name)} onCancel={() => setNaming(null)} />
          : <button className="add-section" onClick={() => setNaming("new")}><PlusIcon /> Add section</button>}
      </>
    );
  };

  const close = () => { setEditing(null); setAdding(null); };
  const editor = edited ? (
    <TaskEditor key={edited.id} task={edited} start={fieldsOf(edited)} sections={sections} onClose={close} onProblem={setError}
      onSave={(fields) => void change(edited.id, fields)}
      onRemove={() => actions.remove(edited)}
      onToggle={() => { actions.change(edited, { done: !edited.completed_at }); close(); }} />
  ) : adding ? (
    <TaskEditor key="new" task={null} start={blankTask(adding)} sections={sections} onClose={close} onProblem={setError}
      onSave={(fields) => void add(fields)} />
  ) : null;

  return (
    <main className={editor && !phone ? "tasks with-editor" : "tasks"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <h1>{query !== null ? "Search" : VIEWS[view]}</h1>
          <div className="header-tools">
            <button className="icon-button" aria-label={query === null ? "Search tasks" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>
              {query === null ? <SearchIcon /> : <CloseIcon />}
            </button>
            <button className="icon-button" {...settings.trigger} aria-label="Task settings"><MoreIcon /></button>
          </div>
        </header>
        {query !== null ? (
          <div className="task-search">
            <input type="search" autoFocus value={query} placeholder="Search tasks" aria-label="Search tasks"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
          </div>
        ) : (
          <div className="views" role="tablist" aria-label="Views" ref={tabs}>
            {(Object.keys(VIEWS) as View[]).map((v) => {
              const count = v === "today" ? open.filter((t) => t.due_date && t.due_date <= now).length : 0;
              return (
                <button key={v} role="tab" aria-selected={v === view} onClick={() => setView(v)}>
                  {VIEWS[v]}{count > 0 && <small className={open.some((t) => isOverdue(t)) ? "late" : ""}>{count}</small>}
                </button>
              );
            })}
          </div>
        )}
        {error && (
          <div className="banner" role="alert">
            {error}
            {list ? <button onClick={() => setError(null)}>Dismiss</button> : <button onClick={() => void load()}>Try again</button>}
          </div>
        )}
        <div className="tasks-scroll">
          <div className="tasks-inner">
            {!phone && query === null && view !== "completed" && (
              <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void addQuickly(); }}>
                <PlusIcon />
                <input value={quick} maxLength={500} placeholder={`Add a task${preset.due_date ? ` for ${dayName(preset.due_date).replace(/^T/, "t")}` : ""}`}
                  aria-label="Add a task" onChange={(e) => setQuick(e.target.value)} />
                <button type="button" className="text-button" onClick={() => { startAdding({ ...preset, title: quick }); setQuick(""); }}>More options</button>
              </form>
            )}
            {list ? content() : !error && <p className="day-empty">Loading your tasks…</p>}
          </div>
        </div>
        {phone && query === null && view !== "completed" && (
          <button className="add-button" onClick={() => startAdding()} aria-label="Add a task"><PlusIcon /></button>
        )}
        {undo && (
          <div className="toast" role="status">
            Task completed
            <button onClick={() => { void change(undo.id, { done: false }); setUndo(null); }}>Undo</button>
          </div>
        )}
      </div>
      {editor && (phone
        ? <Sheet label={edited ? "Edit task" : "New task"} onClose={close}>{editor}</Sheet>
        : <aside className="editor-panel" aria-label={edited ? "Edit task" : "New task"} onKeyDown={(e) => e.key === "Escape" && close()}>{editor}</aside>)}
      {settings.anchor && (
        <Popover anchor={settings.anchor} label="Task settings" onClose={settings.close}>
          <div className="menu-items plain-menu">
            <NotificationsItem onProblem={setError} />
            <button className="mobile-only" onClick={onLogout}>Sign out</button>
          </div>
        </Popover>
      )}
    </main>
  );
}

const fieldsOf = ({ id: _id, created_at: _created, completed_at: _completed, ...fields }: Task): TaskFields => fields;
