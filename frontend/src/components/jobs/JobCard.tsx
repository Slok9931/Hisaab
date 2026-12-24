import { useRef, type DragEvent } from "react";
import { ALL_STAGES, eventIsOver, isClosed, nextStage, STAGES } from "../../jobs";
import { useMessageGestures } from "../../hooks/useMessageGestures";
import type { EventResult, Job, JobFields, Stage } from "../../types";
import { ForwardIcon, LinkOutIcon, MoreIcon, StarIcon, TrashIcon, WebsiteIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { CompanyTile, HowDidItGo, JobMeta, StageBadge, StageIcon } from "./parts";

export interface JobActions {
  open: (job: Job) => void;
  change: (job: Job, fields: Partial<JobFields>) => void;
  /** Says so, and offers to take it back. */
  move: (job: Job, stage: Stage) => void;
  finishEvent: (job: Job, result: EventResult) => void;
  /** Asks first. Resolves to whether it was removed. */
  remove: (job: Job) => Promise<boolean>;
}

/** One application. On phones: swipe right for the next stage, or hold for quick changes. */
export function JobCard({ job, active, actions, stage = false, drag }: {
  job: Job;
  active: boolean;
  actions: JobActions;
  /** Whether to show the stage, where that isn't clear already. */
  stage?: boolean;
  drag?: { onStart: (job: Job) => void; onEnd: () => void };
}) {
  const row = useRef<HTMLLIElement>(null);
  const menu = usePopover();
  const next = nextStage(job.stage);
  const gestures = useMessageGestures(() => menu.openAt(row.current!), () => (next ? actions.move(job, next) : actions.open(job)));
  const then = (act: () => void) => () => { menu.close(); act(); };
  const start = (event: DragEvent) => {
    event.dataTransfer.setData("text/plain", job.company);
    event.dataTransfer.effectAllowed = "move";
    drag!.onStart(job);
  };

  return (
    <>
      <li ref={row} className={`job row${active ? " active" : ""}${isClosed(job) ? " closed" : ""}`} data-job={job.id}
        draggable={!!drag} onDragStart={drag && start} onDragEnd={drag?.onEnd} {...gestures}>
        <span className="swipe-hint" aria-hidden="true">{next ? <StageIcon stage={next} /> : <ForwardIcon />}</span>
        <div className="stack">
          <button className="job-open" onClick={() => actions.open(job)}>
            <CompanyTile company={job.company} />
            <span className="job-name">
              <strong>{job.company}</strong>
              {job.role && <span>{job.role}</span>}
            </span>
            {job.starred && <span className="job-star" title="Starred"><StarIcon /><span className="sr-only">Starred</span></span>}
            <span className="job-meta">{stage && <StageBadge stage={job.stage} />}<JobMeta job={job} /></span>
          </button>
          <button className="icon-button job-more" {...menu.trigger} aria-label={`Options for ${job.company}`}><MoreIcon /></button>
          {!isClosed(job) && eventIsOver(job) && <HowDidItGo onAnswer={(result) => actions.finishEvent(job, result)} />}
        </div>
      </li>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label={job.company} onClose={menu.close}>
          <div className="menu-items plain-menu job-menu">
            <span className="menu-title">Move {job.company} to</span>
            {ALL_STAGES.filter((s) => s !== job.stage).map((s) => (
              <button key={s} onClick={then(() => actions.move(job, s))}><StageIcon stage={s} /> {STAGES[s].name}</button>
            ))}
            <hr />
            <button onClick={then(() => actions.change(job, { starred: !job.starred }))}><StarIcon /> {job.starred ? "Remove the star" : "Star"}</button>
            {job.job_url && <a href={job.job_url} target="_blank" rel="noopener noreferrer" onClick={menu.close}><LinkOutIcon /> Open the job page</a>}
            {job.website && <a href={job.website} target="_blank" rel="noopener noreferrer" onClick={menu.close}><WebsiteIcon /> Open the website</a>}
            <button className="danger" onClick={then(() => void actions.remove(job))}><TrashIcon /> Delete</button>
          </div>
        </Popover>
      )}
    </>
  );
}
