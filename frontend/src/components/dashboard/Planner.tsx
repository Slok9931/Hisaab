import { money, titleOf } from "../../expenses";
import { byMoment, coming, type Coming } from "../../jobs";
import { addDays, dayInSentence, dayName, timeName, toDate, today, toDay, weekdayName, weekdayOf, withoutLaterTimes } from "../../tasks";
import type { Book, Job, Rule, Task, TaskList } from "../../types";
import { BellIcon, CalendarIcon, DoneIcon, EndIcon, ForwardIcon, OverdueIcon, SunIcon } from "../Icons";
import { Card } from "../expenses/Overview";
import { CompanyTile } from "../jobs/parts";
import { Fit } from "./Fit";
import { LaterRow, TaskRow, type TaskActions } from "../tasks/TaskRow";
import { CategoryIcon } from "../ui/CategoryIcon";
import { Ring } from "../ui/Ring";

const DAYS = 7;
/** Of the overdue ones, and of those for a day. The rest is on the Tasks page. */
const LATE_SHOWN = 3;
const TASKS_SHOWN = 8;
/** Of what comes after, as far as there is room. */
const AFTER = 15;
/** With fewer tasks than this for a day, some of what comes after is always shown. */
const FEW = 4;

/** What to do after a day: by date, then what has none. */
export function tasksAfter(open: Task[], day: string) {
  const ahead = withoutLaterTimes(open).filter((t) => t.due_date !== day);
  return [...ahead.filter((t) => t.due_date && t.due_date > day), ...ahead.filter((t) => !t.due_date)].slice(0, AFTER);
}
const ICONS = { event: <CalendarIcon />, deadline: <EndIcon />, reminder: <BellIcon /> };

type JobDate = Coming & { job: Job };
interface Day { day: string; tasks: Task[]; later: Task[]; dates: JobDate[]; rules: Rule[] }

/** Everything with a date in the coming week, whichever page it is from. */
function weekFrom(start: string, open: Task[], jobs: Job[], rules: Rule[]): Day[] {
  const dates = jobs.flatMap((job) => coming(job).map((c) => ({ ...c, job }))).sort(byMoment);
  return Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(start, i);
    return {
      day,
      tasks: open.filter((t) => t.due_date === day),
      later: open.filter((t) => t.later.includes(day)),
      dates: dates.filter((d) => d.day === day),
      rules: rules.filter((r) => r.day === day),
    };
  });
}

const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : "");
const inWords = ({ day, tasks, later, dates, rules }: Day) => {
  const has = [count(tasks.length + later.length, "task"), count(dates.length, "job date"), count(rules.length, "payment")].filter(Boolean);
  return `${toDate(day).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}, ${has.join(", ") || "nothing planned"}`;
};

/** The coming week: tasks, dates of applications and repeating money by day. */
export function Planner({ list, jobs, book, grows, day, onDay, actions }: {
  /** Sorted by urgency. */
  list: TaskList;
  jobs: Job[];
  book: Book | null;
  /** Whether it fills the room that is left, with what comes after the chosen day. */
  grows: boolean;
  day: string;
  onDay: (day: string) => void;
  actions: TaskActions;
}) {
  const now = today();
  const open = list.tasks.filter((t) => !t.completed_at);
  const week = weekFrom(now, open, jobs, book?.rules ?? []);
  const chosen = week.find((d) => d.day === day) ?? week[0];
  const isToday = chosen.day === now;
  const late = isToday ? open.filter((t) => t.due_date && t.due_date < now) : [];
  const done = list.tasks.filter((t) => t.completed_at && toDay(new Date(t.completed_at)) === now).length;
  const left = late.length + week[0].tasks.length;
  const hidden = Math.max(0, late.length - LATE_SHOWN) + Math.max(0, chosen.tasks.length - TASKS_SHOWN);
  const nothing = !late.length && !chosen.tasks.length && !chosen.later.length && !chosen.dates.length && !chosen.rules.length;
  const next = week.find((d) => d.day > chosen.day && d.tasks.length + d.later.length + d.dates.length + d.rules.length > 0);

  const row = (t: Task) => (
    <TaskRow key={t.id} task={t} day={chosen.day} active={false} actions={actions} section={list.sections.find((s) => s.id === t.section_id)} />
  );
  const rows = (tasks: Task[]) => tasks.length > 0 && <ul className="task-list">{tasks.map(row)}</ul>;
  const after = tasksAfter(open, chosen.day);
  const least = Math.max(0, FEW - late.length - chosen.tasks.length - chosen.later.length);

  return (
    <Card className="planner" title={dayName(chosen.day)} icon={<SunIcon />} more={{ label: "All tasks", go: () => { location.hash = "tasks"; } }}>
      <div className="week" role="group" aria-label="The coming week">
        {week.map((d) => (
          <button key={d.day} aria-pressed={d === chosen} aria-label={inWords(d)} onClick={() => onDay(d.day)}>
            <small>{weekdayName(weekdayOf(d.day))}</small>
            <b>{Number(d.day.slice(8))}</b>
            <span>
              {d.tasks.length + d.later.length > 0 && <i className="c-accent" />}
              {d.dates.length > 0 && <i className="c-orange" />}
              {d.rules.length > 0 && <i className="c-violet" />}
            </span>
          </button>
        ))}
      </div>
      {isToday && done > 0 && (
        <p className="day-progress"><Ring done={done} total={done + left} size={18} />{left ? `${done} of ${done + left} tasks done` : done === 1 ? "Your task for today is done" : `All ${done} tasks for today are done`}</p>
      )}
      {late.length > 0 && <><h3 className="late"><OverdueIcon />Overdue</h3>{rows(late.slice(0, LATE_SHOWN))}{chosen.tasks.length > 0 && <h3>Today</h3>}</>}
      {rows(chosen.tasks.slice(0, TASKS_SHOWN))}
      {hidden > 0 && <a className="dash-more" href="#tasks">{hidden} more in Tasks<ForwardIcon /></a>}
      {chosen.later.length > 0 && <ul className="task-list">{chosen.later.map((t) => <LaterRow key={t.id} task={t} onOpen={actions.open} />)}</ul>}
      {chosen.dates.length + chosen.rules.length > 0 && (
        <ul className="entries">
          {chosen.dates.map((d) => (
            <li key={d.type + d.job.id}>
              <a className="entry" href={`#jobs/${d.job.id}`}>
                <CompanyTile company={d.job.company} />
                <span className="entry-text"><strong>{d.job.company}</strong><small>{ICONS[d.type]}{d.type === "deadline" ? "Last day to apply" : d.text}</small></span>
                {d.time && <span className="entry-amount">{timeName(d.time)}</span>}
              </a>
            </li>
          ))}
          {book && chosen.rules.map((r) => (
            <li key={r.id}>
              <a className="entry" href="#expenses">
                <CategoryIcon category={book.categories.find((c) => c.id === r.category) ?? book.categories[0]} />
                <span className="entry-text"><strong>{titleOf(r, book.categories)}</strong><small>Added by itself</small></span>
                <span className={`entry-amount ${r.kind}`}>{r.kind === "income" && "+"}{money(r.amount, book.currency)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {nothing && (
        <div className="day-free">
          <DoneIcon />
          <p><strong>{isToday ? (done ? "No tasks left for today" : "Nothing due today") : "Nothing planned"}</strong>
            {next ? <button onClick={() => onDay(next.day)}>Next is {dayInSentence(next.day)}<ForwardIcon /></button> : "The rest of the week is free too"}</p>
        </div>
      )}
      {after.length > 0 && <Fit className="task-list" min={least && least + 1} grows={grows} heading><li key="heading" className="fit-heading"><h3>{after[0].due_date ? "Coming up" : "Whenever you have time"}</h3></li>{after.map(row)}</Fit>}
    </Card>
  );
}
