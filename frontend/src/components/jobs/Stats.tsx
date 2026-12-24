import { useCallback, useMemo } from "react";
import { isClosed, OPEN_STAGES, reached, SOURCES, STAGES, weekOf } from "../../jobs";
import { addDays, toDate, today } from "../../tasks";
import type { Job, JobFields } from "../../types";
import { Chart, textStyle, tip, tooltip, type Colours } from "../expenses/Chart";
import { SwapIcon, TargetIcon, TrendIcon } from "../Icons";
import { share } from "./parts";

const WEEKS = 12;
const shortDay = (day: string) => toDate(day).toLocaleDateString([], { day: "numeric", month: "short" });
const applications = (count: number) => (count === 1 ? "1 application" : `${count} applications`);

function Weeks({ jobs }: { jobs: Job[] }) {
  const weeks = useMemo(() => {
    const first = addDays(weekOf(today()), -7 * (WEEKS - 1));
    const counts = new Map<string, number>();
    for (const { applied_on } of jobs) if (applied_on) counts.set(weekOf(applied_on), (counts.get(weekOf(applied_on)) ?? 0) + 1);
    return Array.from({ length: WEEKS }, (_, i) => addDays(first, i * 7)).map((week) => ({ week, count: counts.get(week) ?? 0 }));
  }, [jobs]);
  const build = useCallback((colour: Colours) => ({
    grid: { left: 4, right: 4, top: 12, bottom: 2, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    xAxis: {
      type: "category", data: weeks.map((w) => shortDay(w.week)), axisTick: { show: false }, axisLine: { lineStyle: { color: colour("line") } },
      axisLabel: { ...textStyle(colour("muted")), hideOverlap: true },
    },
    yAxis: { type: "value", minInterval: 1, splitNumber: 3, splitLine: { lineStyle: { color: colour("line") } }, axisLabel: textStyle(colour("muted")) },
    tooltip: {
      ...tooltip(colour), trigger: "axis", axisPointer: { type: "none" },
      formatter: ([{ dataIndex: i }]: { dataIndex: number }[]) =>
        tip(`${shortDay(weeks[i].week)} to ${shortDay(addDays(weeks[i].week, 6))}`, [{ value: applications(weeks[i].count) }]),
    },
    series: [{ type: "bar", barMaxWidth: 26, barCategoryGap: "32%", itemStyle: { color: colour("accent"), borderRadius: [4, 4, 0, 0] }, data: weeks.map((w) => w.count) }],
  }), [weeks]);
  return <Chart className="bar-chart" build={build} label={`Applications by week: ${weeks.map((w) => `${shortDay(w.week)} ${w.count}`).join(", ")}`} />;
}

/** How far your applications get, how you applied, and how many you send. */
export function Stats({ jobs }: { jobs: Job[] }) {
  const sent = jobs.map((job) => ({ job, far: reached(job) })).filter(({ far }) => far > 0);
  if (!sent.length) {
    return (
      <div className="empty-tasks"><span><TrendIcon /></span><h2>No numbers yet</h2>
        <p>Once you have applied somewhere, you see here how far your applications get.</p></div>
    );
  }
  const total = sent.length;
  const got = (stage: number, list = sent) => list.filter(({ far }) => far >= stage).length;
  // An answer is a next step, or a no.
  const answered = sent.filter(({ job, far }) => far > 1 || job.stage === "rejected").length;
  const percent = (part: number, whole = total) => `${Math.round((part / whole) * 100)}%`;
  const sources = [...(Object.keys(SOURCES) as NonNullable<JobFields["source"]>[]), null]
    .map((source) => ({ name: source ? SOURCES[source] : "Not filled in", list: sent.filter(({ job }) => job.source === source) }))
    .filter(({ list }) => list.length);

  return (
    <div className="job-stats">
      <dl className="stat-tiles">
        <div><dt>Applied</dt><dd>{total}</dd></div>
        <div><dt>In progress</dt><dd>{sent.filter(({ job }) => !isClosed(job) && job.stage !== "offer").length}</dd></div>
        <div><dt>Got an answer</dt><dd>{percent(answered)}</dd></div>
        <div><dt>Offers</dt><dd>{got(4)}</dd></div>
      </dl>
      <section className="money-card">
        <header><h2><TargetIcon />How far they get</h2></header>
        <ol className="funnel">
          {OPEN_STAGES.slice(1).map((stage, i) => (
            <li key={stage} style={share(got(i + 1), total)}>
              <span>{STAGES[stage].name}</span><i aria-hidden="true" /><b>{got(i + 1)}</b><small>{percent(got(i + 1))}</small>
            </li>
          ))}
        </ol>
        <p className="card-note">Of everything you applied for, also what has ended since. A skipped stage counts as passed.</p>
      </section>
      <section className="money-card">
        <header><h2><TrendIcon />Applications by week</h2></header>
        <Weeks jobs={jobs} />
      </section>
      <section className="money-card">
        <header><h2><SwapIcon />What works for you</h2></header>
        <table className="source-table">
          <thead><tr><th scope="col">Applied through</th><th scope="col">Sent</th><th scope="col">Interviews</th><th scope="col">Offers</th></tr></thead>
          <tbody>
            {sources.map(({ name, list }) => (
              <tr key={name}><th scope="row">{name}</th><td>{list.length}</td><td>{got(3, list)}</td><td>{got(4, list)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
