import type { CSSProperties, ReactNode } from "react";
import { coming, companyColour, isClosed, PLACES, quietDays, STAGES, whenName, yearlyPay } from "../../jobs";
import { today } from "../../tasks";
import type { EventResult, Job, JobFields, Stage } from "../../types";
import {
  AppliedIcon, BellIcon, CalendarIcon, CheckIcon, ClockIcon, CloseIcon, CoinsIcon, EndIcon, InterviewIcon, OfferIcon, PlaceIcon, RejectedIcon,
  SavedIcon, TestIcon, WithdrawnIcon,
} from "../Icons";

const STAGE_ICONS: Record<Stage, ReactNode> = {
  saved: <SavedIcon />, applied: <AppliedIcon />, test: <TestIcon />, interview: <InterviewIcon />, offer: <OfferIcon />,
  rejected: <RejectedIcon />, withdrawn: <WithdrawnIcon />,
};
/** The picture of a stage in its colour. */
export const StageIcon = ({ stage }: { stage: Stage }) => (
  <span className={`category-icon stage-icon c-${STAGES[stage].colour}`} aria-hidden="true">{STAGE_ICONS[stage]}</span>
);
export const StageBadge = ({ stage }: { stage: Stage }) => (
  <span className={`stage-badge c-${STAGES[stage].colour}`}>{STAGE_ICONS[stage]}{STAGES[stage].name}</span>
);

/** The first letter of the company, in a colour of its own. */
export const CompanyTile = ({ company }: { company: string }) => (
  <span className={`category-icon company-tile c-${companyColour(company)}`} aria-hidden="true">{[...company.trim()][0]?.toUpperCase() ?? "?"}</span>
);

const COMING_ICONS = { event: <CalendarIcon />, deadline: <EndIcon />, reminder: <BellIcon /> };
/** What comes next for an application, what it pays and where it is. */
export function JobMeta({ job, dates = true }: { job: Job; dates?: boolean }) {
  const next = coming(job);
  const quiet = quietDays(job);
  const where = [job.location, job.place && job.place !== "office" && PLACES[job.place]].filter(Boolean).join(", ");
  const missing = dates && (job.stage === "test" || job.stage === "interview") && !job.event_date && quiet === null
    && !job.timeline.some((m) => m.type === "event" && (m.event === "assignment" ? "test" : m.event) === job.stage);
  return (
    <>
      {dates && next.map((c) => (
        <span key={c.type} className={c.day < today() ? "late" : c.type === "reminder" ? "" : "due"}
          title={c.type === "reminder" ? c.text : undefined}>
          {COMING_ICONS[c.type]}{c.type === "reminder" ? <span className="sr-only">{c.text} </span> : `${c.text}: `}{whenName(c.day, c.time)}
        </span>
      ))}
      {missing && <span><CalendarIcon />No date yet</span>}
      {quiet !== null && <span className="quiet"><ClockIcon />Quiet for {quiet} days</span>}
      {job.pay && <span>{!isClosed(job) && yearlyPay(job.pay) > 0 && <CoinsIcon />}{job.pay}</span>}
      {where && <span><PlaceIcon />{where}</span>}
    </>
  );
}

/** Asks how an event went that is over. */
export function HowDidItGo({ onAnswer }: { onAnswer: (result: EventResult) => void }) {
  return (
    <div className="how-it-went" role="group" aria-label="How did it go?">
      <button type="button" className="cleared" onClick={() => onAnswer("cleared")}><CheckIcon /> Cleared it</button>
      <button type="button" onClick={() => onAnswer("waiting")}><ClockIcon /> Waiting</button>
      <button type="button" className="failed" onClick={() => onAnswer("failed")}><CloseIcon /> Didn't</button>
    </div>
  );
}

export const share = (part: number, whole: number) => ({ "--share": whole ? part / whole : 0 }) as CSSProperties;
export const titleOf = (job: Pick<JobFields, "company" | "role">) => (job.role ? `${job.company}, ${job.role}` : job.company);
