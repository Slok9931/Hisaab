import { useState } from "react";
import { byNext, isClosed, SOURCES, yearlyPay } from "../../jobs";
import type { Job, JobFields } from "../../types";
import { AllIcon, CloseIcon, CoinsIcon, CompanyIcon, OptionsIcon, SwapIcon, TagIcon, UpcomingIcon, ClockIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Options } from "../ui/Options";
import { JobCard, type JobActions } from "./JobCard";

const SORTS = {
  next: { name: "What's next", icon: <UpcomingIcon />, by: byNext },
  newest: { name: "Newest", icon: <ClockIcon />, by: (a: Job, b: Job) => b.created_at.localeCompare(a.created_at) },
  pay: { name: "Highest pay", icon: <CoinsIcon />, by: (a: Job, b: Job) => yearlyPay(b.pay) - yearlyPay(a.pay) || byNext(a, b) },
  company: { name: "Company", icon: <CompanyIcon />, by: (a: Job, b: Job) => a.company.localeCompare(b.company) },
};
type Sort = keyof typeof SORTS;
const SHOWN = { open: "Open", starred: "Starred", closed: "Closed", all: "All" };
type Shown = keyof typeof SHOWN;
type Source = NonNullable<JobFields["source"]>;

/** Every application, to filter and to put in order. */
export function JobList({ jobs, activeId, actions }: { jobs: Job[]; activeId: string | null; actions: JobActions }) {
  const [shown, setShown] = useState<Shown>("open");
  const [sort, setSort] = useState<Sort>("next");
  const [source, setSource] = useState<Source | null>(null);
  const sorting = usePopover();
  const filter = usePopover();
  const list = jobs
    .filter((j) => (shown === "all" || (shown === "starred" ? j.starred : isClosed(j) === (shown === "closed"))) && (!source || j.source === source))
    .sort(SORTS[sort].by);
  return (
    <>
      <div className="filters job-filters">
        <div className="segments" role="radiogroup" aria-label="Show">
          {(Object.keys(SHOWN) as Shown[]).map((s) => <button key={s} role="radio" aria-checked={s === shown} onClick={() => setShown(s)}>{SHOWN[s]}</button>)}
        </div>
        <button className={source ? "choice set" : "choice"} {...filter.trigger}><OptionsIcon /><span>{source ? SOURCES[source] : "Applied through"}</span></button>
        {source && <button className="icon-button" onClick={() => setSource(null)} aria-label="However you applied"><CloseIcon /></button>}
        <button className="choice" {...sorting.trigger}><SwapIcon /><span>{SORTS[sort].name}</span></button>
      </div>
      {list.length ? (
        <ul className="job-list wide-rows">{list.map((j) => <JobCard key={j.id} job={j} stage active={j.id === activeId} actions={actions} />)}</ul>
      ) : (
        <div className="empty-tasks"><span><AllIcon /></span><h2>Nothing to show</h2><p>No application fits what you chose above.</p></div>
      )}
      {sorting.anchor && (
        <Popover anchor={sorting.anchor} label="Order" onClose={sorting.close}>
          <div className="picker"><Options label="Order" value={sort} onPick={(s) => { setSort(s); sorting.close(); }}
            options={(Object.keys(SORTS) as Sort[]).map((s) => ({ value: s, label: SORTS[s].name, icon: SORTS[s].icon }))} /></div>
        </Popover>
      )}
      {filter.anchor && (
        <Popover anchor={filter.anchor} label="Applied through" onClose={filter.close}>
          <div className="picker"><Options<Source | null> label="Applied through" value={source} onPick={(s) => { setSource(s); filter.close(); }}
            options={[{ value: null, label: "Any way" }, ...(Object.keys(SOURCES) as Source[]).map((s) => ({ value: s, label: SOURCES[s] }))].map((o) => ({ ...o, icon: <TagIcon /> }))} /></div>
        </Popover>
      )}
    </>
  );
}
