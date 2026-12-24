import { useEffect, useRef, useState, type DragEvent } from "react";
import { byNext, CLOSED_STAGES, OPEN_STAGES, STAGES } from "../../jobs";
import type { Job, Stage } from "../../types";
import { PlusIcon } from "../Icons";
import { JobCard, type JobActions } from "./JobCard";
import { StageIcon } from "./parts";

const EMPTY: Record<Stage, string> = {
  saved: "Jobs you want to apply for", applied: "Where you sent an application", test: "Online tests to take", interview: "Interviews to go to",
  offer: "The good part", rejected: "None, good", withdrawn: "None",
};
const inStages = (jobs: Job[], stages: Stage[]) => jobs.filter((j) => stages.includes(j.stage)).sort(byNext);

interface Props {
  jobs: Job[];
  activeId: string | null;
  actions: JobActions;
}

/** A column for each stage. Drag an application to another one to move it. */
export function Board({ jobs, activeId, actions, onAdd }: Props & { onAdd: (stage: Stage) => void }) {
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
  const list = (shown: Job[], stage = false) => (
    <ul className="job-list">{shown.map((j) => <JobCard key={j.id} job={j} stage={stage} active={j.id === activeId} actions={actions} drag={drag} />)}</ul>
  );
  const closed = inStages(jobs, CLOSED_STAGES);

  return (
    <div className={dragged ? "board dragging" : "board"}>
      {OPEN_STAGES.map((stage) => {
        const shown = inStages(jobs, [stage]);
        const { name } = STAGES[stage];
        return (
          <section key={stage} aria-label={name} className={over === stage && dragged?.stage !== stage ? "column over" : "column"} {...target(stage)}>
            <header>
              <StageIcon stage={stage} /><h2>{name}</h2><small>{shown.length}</small>
              <button className="icon-button" onClick={() => onAdd(stage)} aria-label={`Add to ${name}`} title={`Add to ${name}`}><PlusIcon /></button>
            </header>
            {shown.length ? list(shown) : <p>{EMPTY[stage]}</p>}
          </section>
        );
      })}
      <section aria-label="Closed" className="column">
        <header><StageIcon stage="rejected" /><h2>Closed</h2><small>{closed.length}</small></header>
        {dragged && (
          <div className="drop-zones">
            {CLOSED_STAGES.map((stage) => (
              <div key={stage} className={over === stage ? "over" : ""} {...target(stage)}><StageIcon stage={stage} />{STAGES[stage].name}</div>
            ))}
          </div>
        )}
        {closed.length ? list(closed, true) : !dragged && <p>What ended without an offer</p>}
      </section>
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
