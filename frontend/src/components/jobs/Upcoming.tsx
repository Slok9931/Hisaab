import { byMoment, coming, eventIsOver, isClosed, quietDays, type Coming } from "../../jobs";
import { dayName, timeName, today } from "../../tasks";
import type { Job } from "../../types";
import { BellIcon, CalendarIcon, EndIcon, OverdueIcon, UpcomingIcon } from "../Icons";
import { Columns, Split } from "../ui/Columns";
import { JobCard, type JobActions } from "./JobCard";
import { CompanyTile } from "./parts";

const ICONS = { event: <CalendarIcon />, deadline: <EndIcon />, reminder: <BellIcon /> };

/** Tests, interviews, last days and reminders by date, after what waits for you. */
export function Upcoming({ jobs, roomy, activeId, actions }: { jobs: Job[]; roomy: boolean; activeId: string | null; actions: JobActions }) {
  const now = today();
  const needsYou = jobs.filter((j) => !isClosed(j) && (eventIsOver(j) || quietDays(j) !== null || coming(j).some((c) => c.type === "deadline" && c.day < now)));
  const ahead = jobs.flatMap((job) => coming(job).filter((c) => c.day >= now && !(c.type === "event" && eventIsOver(job))).map((c) => ({ ...c, job }))).sort(byMoment);
  const days = new Map<string, (Coming & { job: Job })[]>();
  for (const c of ahead) days.set(c.day, [...(days.get(c.day) ?? []), c]);

  if (!needsYou.length && !ahead.length) {
    return (
      <div className="empty-tasks"><span><UpcomingIcon /></span><h2>Nothing planned</h2>
        <p>Last days to apply, tests, interviews and reminders appear here by date.</p></div>
    );
  }
  const waiting = needsYou.length > 0 && (
    <section className="group late">
      <div className="group-heading"><h2><OverdueIcon />Needs you<small>{needsYou.length}</small></h2></div>
      <ul className={roomy ? "card-grid job-grid" : "job-list"}>{needsYou.map((j) => <JobCard key={j.id} job={j} stage active={j.id === activeId} actions={actions} />)}</ul>
    </section>
  );
  const dates = [...days].map(([day, items]) => (
    <section key={day} className="group">
      <div className="group-heading"><h2>{dayName(day)}</h2></div>
      <ul className="entries boxed">
        {items.map((c) => (
          <li key={c.type + c.job.id}>
            <button className={c.job.id === activeId ? "entry active" : "entry"} onClick={() => actions.open(c.job)}>
              <CompanyTile company={c.job.company} />
              <span className="entry-text">
                <strong>{c.job.company}{c.job.role && <span className="role"> {c.job.role}</span>}</strong>
                <small>{ICONS[c.type]}{c.type === "deadline" ? "Last day to apply" : c.text}</small>
              </span>
              {c.time && <span className="entry-amount">{timeName(c.time)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  ));
  if (!waiting) return <Columns roomy={roomy}>{dates}</Columns>;
  return <Split side={roomy && dates.length > 0 && dates}>{waiting}{!roomy && dates}</Split>;
}
