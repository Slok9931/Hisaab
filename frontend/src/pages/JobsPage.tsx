import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, JOBS_EXPORT_URL } from "../api";
import { Board, StagePager } from "../components/jobs/Board";
import { JobCard, type JobActions } from "../components/jobs/JobCard";
import { JobEditor } from "../components/jobs/JobEditor";
import { JobList } from "../components/jobs/JobList";
import { StageBadge, titleOf } from "../components/jobs/parts";
import { Stats } from "../components/jobs/Stats";
import { Upcoming } from "../components/jobs/Upcoming";
import {
  BoardIcon, BriefcaseIcon, CloseIcon, DoneIcon, DownloadIcon, ListIcon, MoreIcon, OptionsIcon, PlusIcon, RetryIcon, SearchIcon, TrendIcon, UndoIcon,
  UpcomingIcon,
} from "../components/Icons";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { useConfirm } from "../components/ui/Confirm";
import { isPhone } from "../device";
import { useJobs } from "../hooks/useJobs";
import { useRoomy } from "../hooks/useRoomy";
import { blankJob, byNext, eventIsOver, isClosed, readLine, STAGES } from "../jobs";
import { clearNotifications } from "../push";
import { dayName, today } from "../tasks";
import type { EventResult, Job, JobFields, Stage } from "../types";

const VIEWS = {
  board: { name: "Board", icon: <BoardIcon /> },
  list: { name: "List", icon: <ListIcon /> },
  upcoming: { name: "Upcoming", icon: <UpcomingIcon /> },
  stats: { name: "Progress", icon: <TrendIcon /> },
};
type View = keyof typeof VIEWS;
const VIEW_KEY = "hisaab:jobs-view";
const TOAST_MS = 6000;
const savedView = () => {
  const saved = sessionStorage.getItem(VIEW_KEY);
  return saved && saved in VIEWS ? (saved as View) : "board";
};

const found = (job: Job, words: string[]) => {
  const text = [job.company, job.role, job.location, job.pay, job.portal, job.notes, job.resume, STAGES[job.stage].name, ...job.contacts.map((c) => `${c.name} ${c.reach}`),
    ...job.timeline.map((m) => m.text)].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
};

type Editing = { type: "new"; key: number; start: JobFields } | { type: "job"; id: string };

export function JobsPage({ openId, onSignedOut }: { openId: string | null; onSignedOut: () => void }) {
  const { jobs, error, setError, load, save, change, remove } = useJobs(onSignedOut);
  const [view, setView] = useState<View>(savedView);
  const [stage, setStage] = useState<Stage>("applied");
  const [query, setQuery] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [line, setLine] = useState("");
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const menu = usePopover();
  const confirm = useConfirm();
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const roomy = useRoomy(scroll);
  const opened = useRef(0);

  useEffect(() => sessionStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [view, stage]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  const loaded = !!jobs;
  // A reminder was pressed.
  useEffect(() => {
    if (!openId || !loaded) return;
    setEditing({ type: "job", id: openId });
    void clearNotifications(`job-${openId}`);
    location.replace("#jobs");
  }, [openId, loaded]);
  // On phones, start with the first stage that has something in it.
  useEffect(() => {
    if (jobs?.length && !jobs.some((j) => j.stage === stage)) setStage([...jobs].sort(byNext).find((j) => !isClosed(j))?.stage ?? jobs[0].stage);
  }, [loaded]);

  const close = () => setEditing(null);
  const startNew = (start: Partial<JobFields> = {}) => setEditing({ type: "new", key: ++opened.current, start: blankJob(start) });
  const startIn = (s: Stage) => startNew({ stage: s, ...(s === "applied" && { applied_on: today() }) });

  const actions = useMemo<JobActions>(() => ({
    open: (job) => setEditing({ type: "job", id: job.id }),
    change: (job, fields) => void change(job.id, fields),
    move: (job, next) => {
      setToast({ text: `${job.company} is in ${STAGES[next].name}`, undo: () => void change(job.id, { stage: job.stage, applied_on: job.applied_on }) });
      void change(job.id, { stage: next, ...(next === "applied" && !job.applied_on && { applied_on: today() }) })
        .then((done) => { if (!done) setToast(null); }); // It isn't there after all.
    },
    finishEvent: (job, result: EventResult) => {
      setToast({ text: { cleared: `Well done! Set the next stage of ${job.company} when you know it`, waiting: "Noted in the timeline", failed: `${job.company} is in Rejected. The next one is yours` }[result] });
      void save(() => api.jobs.finishEvent(job.id, result), (now) => now.map((j) => (j.id === job.id
        ? { ...j, event_kind: null, event_date: null, event_time: null, stage: result === "failed" ? "rejected" : j.stage } : j)));
    },
    remove: async (job) => {
      if (!(await confirm({ title: `Delete “${titleOf(job)}”?`, text: "Its notes and timeline are deleted with it. To keep them, move it to Rejected or Withdrawn.", action: "Delete" }))) return false;
      setEditing((now) => (now?.type === "job" && now.id === job.id ? null : now));
      void remove(job.id).then((done) => done && setToast({ text: `Deleted ${job.company}` }));
      return true;
    },
  }), [change, confirm, remove, save]);

  const add = async (fields: JobFields) => {
    const added = await save(() => api.jobs.add(fields));
    if (!added) return false;
    setStage(added.result.stage);
    setToast({ text: `Added ${added.result.company}`, undo: () => void remove(added.result.id) });
    return true;
  };
  const read = line.trim() ? readLine(line) : null;
  const addLine = async () => {
    if (!read) return;
    const typed = line;
    setLine("");
    if (!(await add(read))) setLine(typed);
  };

  const job = editing?.type === "job" ? jobs?.find((j) => j.id === editing.id) : undefined;
  const activeId = job?.id ?? null;
  const waiting = jobs?.filter((j) => !isClosed(j) && eventIsOver(j)).length ?? 0;
  const empty = (title: string, text: string, icon: ReactNode) => <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p></div>;

  const content = (): ReactNode => {
    if (!jobs) return !error && <div className="skeleton" role="status" aria-label="Loading your applications"><i /><i /><i /></div>;
    if (query !== null) {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return empty("Search your applications", "By company, role, place, person or note.", <SearchIcon />);
      const list = jobs.filter((j) => found(j, words)).sort(byNext);
      if (!list.length) return empty("Nothing found", "Try another word.", <SearchIcon />);
      return <ul className="job-list wide-rows">{list.map((j) => <JobCard key={j.id} job={j} stage active={j.id === activeId} actions={actions} />)}</ul>;
    }
    if (!jobs.length) {
      return (
        <div className="welcome">
          {empty("Where will you work?", phone ? "Add the companies you like, and follow each one from applying to the offer."
            : "Type a company and a role above, such as “Infosys SDE 9 LPA by 5 Jan”, and follow it from applying to the offer.", <BriefcaseIcon />)}
          <button className="pill" onClick={() => startNew()}>Add your first application</button>
        </div>
      );
    }
    if (view === "list") return <JobList jobs={jobs} activeId={activeId} actions={actions} />;
    if (view === "upcoming") return <Upcoming jobs={jobs} roomy={roomy} activeId={activeId} actions={actions} />;
    if (view === "stats") return <Stats jobs={jobs} roomy={roomy} />;
    return phone
      ? <StagePager jobs={jobs} activeId={activeId} actions={actions} stage={stage} onStage={setStage} />
      : <Board jobs={jobs} activeId={activeId} actions={actions} onAdd={startIn} />;
  };

  const editor = editing?.type === "new" ? (
    <JobEditor key={editing.key} job={null} start={editing.start} onSave={(fields) => void add({ ...editing.start, ...fields })} onClose={close} onProblem={setError} />
  ) : job && (
    <JobEditor key={job.id} job={job} start={job} onClose={close} onProblem={setError}
      onSave={(fields) => void change(job.id, fields)} onRemove={() => actions.remove(job)} onFinishEvent={(result) => actions.finishEvent(job, result)}
      timeline={{
        add: async (note) => !!(await save(() => api.jobs.addNote(job.id, note))),
        change: (moment, fields) => void save(() => api.jobs.changeMoment(job.id, moment.id, fields)),
        remove: (moment) => void save(() => api.jobs.removeMoment(job.id, moment.id), (now) => now.map((j) => (
          j.id === job.id ? { ...j, timeline: j.timeline.filter((m) => m.id !== moment.id) } : j))),
      }} />
  );
  const editorName = editing?.type === "new" ? "New application" : "Edit application";
  const wide = view === "board" && query === null && !!jobs?.length;

  return (
    <main className={editor && !phone ? "tasks jobs with-editor" : "tasks jobs"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <div><h1>{query !== null ? "Search" : "Jobs"}</h1></div>
          <div className="header-tools">
            <button className="icon-button" aria-label={query === null ? "Search applications" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>
              {query === null ? <SearchIcon /> : <CloseIcon />}
            </button>
            <button className="icon-button" {...menu.trigger} aria-label="More"><MoreIcon /></button>
          </div>
        </header>
        {query !== null ? (
          <div className="task-search">
            <SearchIcon />
            <input type="search" autoFocus value={query} maxLength={100} placeholder="Search applications" aria-label="Search applications"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
          </div>
        ) : (
          <div className="views" role="tablist" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={v === view} aria-label={VIEWS[v].name} title={VIEWS[v].name} onClick={() => setView(v)}>
                {VIEWS[v].icon}<span>{VIEWS[v].name}</span>
                {v === "upcoming" && waiting > 0 && <small className="late" title="Waiting for you">{waiting}</small>}
              </button>
            ))}
          </div>
        )}
        {error && (
          <Banner error action={jobs
            ? { label: "Dismiss", icon: <CloseIcon />, run: () => setError(null) }
            : { label: "Try again", icon: <RetryIcon />, run: () => void load() }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}>
          <div className={wide ? "tasks-inner wide" : "tasks-inner"}>
            {!phone && jobs && query === null && view !== "stats" && (
              <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void addLine(); }}>
                <PlusIcon />
                <input value={line} maxLength={400} placeholder="Add a job, such as “Infosys SDE 9 LPA by 5 Jan”, or paste its link" aria-label="Add a job" onChange={(e) => setLine(e.target.value)} />
                {read && (
                  <span className="read" aria-live="polite">
                    <StageBadge stage={read.stage} /><b>{read.company}</b>
                    <span>{[read.role, read.pay, read.deadline && `by ${dayName(read.deadline)}`].filter(Boolean).join(", ")}</span>
                  </span>
                )}
                <button type="button" className="icon-button" aria-label="More options" title="More options"
                  onClick={() => {
                    if (!line.trim() && editing?.type === "new") return; // Keeps what is filled in already.
                    startNew(read ?? {});
                    setLine("");
                  }}><OptionsIcon /></button>
                {read && <button type="submit" className="pill">Add</button>}
              </form>
            )}
            {content()}
          </div>
        </div>
        {phone && jobs && query === null && view !== "stats" && (
          <button className="add-button" onClick={() => (view === "board" && !isClosed({ stage }) ? startIn(stage) : startNew())} aria-label="Add an application"><PlusIcon /></button>
        )}
        {toast && (
          <div className="toast" role="status">
            <DoneIcon /> {toast.text}
            {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}><UndoIcon /> Undo</button>}
          </div>
        )}
      </div>
      {editor && (phone
        ? <Sheet key={activeId ?? "new"} label={editorName} onClose={close}>{editor}</Sheet>
        : <aside className="editor-panel" aria-label={editorName} onKeyDown={(e) => {
            if (e.key === "Escape" && !document.querySelector(":popover-open, dialog[open]")) close();
          }}>{editor}</aside>)}
      {menu.anchor && (
        <Popover anchor={menu.anchor} label="More" onClose={menu.close}>
          <div className="menu-items plain-menu">
            <button onClick={() => { menu.close(); startNew(); }}><PlusIcon /> New application</button>
            <a href={JOBS_EXPORT_URL} download onClick={menu.close}><DownloadIcon /> Download as a spreadsheet</a>
          </div>
        </Popover>
      )}
    </main>
  );
}
