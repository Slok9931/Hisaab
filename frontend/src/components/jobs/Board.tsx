import { useEffect, useRef, useState, type DragEvent } from "react";
import { byNext, CLOSED_STAGES, OPEN_STAGES, STAGES } from "../../jobs";
import type { Job, Stage } from "../../types";
import { AllIcon, PlusIcon } from "../Icons";
import { JobCard, type JobActions } from "./JobCard";
import { StageIcon } from "./parts";

const EMPTY: Record<Stage, string> = {
  saved: "Jobs you want to apply for", applied: "Where you sent an application", test: "Online tests and assignments", interview: "Interviews to go to",
  offer: "The good part", rejected: "None, good", withdrawn: "None",
};
const inStages = (jobs: Job[], stages: Stage[]) => jobs.filter((j) => stages.includes(j.stage)).sort(byNext);

interface Props {
  jobs: Job[];
  activeId: string | null;
  actions: JobActions;
}

/** What needs you comes first, and the many that only wait come last, with all the room there is. */
const GROUPS: Stage[] = ["offer", "interview", "test", "saved", "applied"];

/** All stages on top, to choose one or to drop an application on, and the applications by stage below. */
export function Board({ jobs, activeId, actions, onAdd }: Props & { onAdd: (stage: Stage) => void }) {
  const [only, setOnly] = useState<Stage | null>(null);
  const [dragged, setDragged] = useState<Job | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const stop = () => { setDragged(null); setOver(null); };
  const target = (stage: Stage) => ({
    onDragOver: (event: DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (over !== stage) setOver(stage);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver((now) => (now === stage ? null : now));
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (dragged && dragged.stage !== stage) actions.move(dragged, stage);
      stop();
    },
  });
  const drag = { onStart: setDragged, onEnd: stop };
  const open = inStages(jobs, OPEN_STAGES).length;
  const groups = only ? [only] : GROUPS.filter((stage) => jobs.some((j) => j.stage === stage));

  return (
    <div className={dragged ? "board dragging" : "board"}>
      <div className="stage-rail" role="tablist" aria-label="Stages">
        <button role="tab" aria-selected={!only} className="c-accent" onClick={() => setOnly(null)}>
          <span className="category-icon stage-icon" aria-hidden="true"><AllIcon /></span><b>{open}</b><span>All open</span>
        </button>
        {[...OPEN_STAGES, ...CLOSED_STAGES].map((stage) => (
          <button key={stage} role="tab" aria-selected={only === stage} onClick={() => setOnly(stage)} {...target(stage)}
            className={`c-${STAGES[stage].colour}${over === stage && dragged?.stage !== stage ? " over" : ""}`}>
            <StageIcon stage={stage} /><b>{inStages(jobs, [stage]).length}</b><span>{STAGES[stage].name}</span>
          </button>
        ))}
      </div>
      <div className="stage-groups"><div>{groups.map((stage) => {
        const shown = inStages(jobs, [stage]);
        const { name } = STAGES[stage];
        return (
          <section key={stage} aria-label={name} className={`stage-group${!only && shown.length < 4 ? ` cards-${shown.length}` : ""}`}>
            <header>
              <StageIcon stage={stage} /><h2>{name}</h2><small>{shown.length}</small>
              {!CLOSED_STAGES.includes(stage) && (
                <button className="icon-button" onClick={() => onAdd(stage)} aria-label={`Add to ${name}`} title={`Add to ${name}`}><PlusIcon /></button>
              )}
            </header>
            {shown.length
              ? <ul className="job-list card-grid">{shown.map((j) => <JobCard key={j.id} job={j} active={j.id === activeId} actions={actions} drag={drag} />)}</ul>
              : <p className="stage-none">{EMPTY[stage]}</p>}
          </section>
        );
      })}</div></div>
      {!groups.length && <p className="stage-none">Nothing is open. What has ended is in Rejected and Withdrawn above.</p>}
    </div>
  );
}

/** The same on phones: one stage at a time. */
export function StagePager({ jobs, activeId, actions, stage, onStage }: Props & { stage: Stage; onStage: (stage: Stage) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  // Keeps the chosen one in sight.
  useEffect(() => {
    const chosen = bar.current!.querySelector<HTMLElement>('[aria-selected="true"]')!;
    bar.current!.scrollTo({ left: chosen.offsetLeft - (bar.current!.clientWidth - chosen.offsetWidth) / 2, behavior: "smooth" });
  }, [stage]);
  const shown = inStages(jobs, [stage]);
  return (
    <>
      <div className="stage-tabs" role="tablist" aria-label="Stages" ref={bar}>
        {([...OPEN_STAGES, ...CLOSED_STAGES]).map((s) => (
          <button key={s} role="tab" aria-selected={s === stage} className={`c-${STAGES[s].colour}`} onClick={() => onStage(s)}>
            {STAGES[s].name}<small>{jobs.filter((j) => j.stage === s).length}</small>
          </button>
        ))}
      </div>
      {shown.length ? (
        <>
          <ul className="job-list">{shown.map((j) => <JobCard key={j.id} job={j} active={j.id === activeId} actions={actions} />)}</ul>
          {!CLOSED_STAGES.includes(stage) && stage !== "offer" && <p className="job-tip">Swipe one to the right for the next stage, or hold it for more.</p>}
        </>
      ) : (
        <div className="empty-tasks stage-empty"><StageIcon stage={stage} /><h2>Nothing here</h2><p>{EMPTY[stage]}</p></div>
      )}
    </>
  );
}
