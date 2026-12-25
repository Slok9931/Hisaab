import type { ReactNode } from "react";
import { ALL, daysIn, money, monthName, spentIn, sum } from "../../expenses";
import { byMoment, coming, eventIsOver, eventName, isClosed, OPEN_STAGES, quietDays, STAGES, weekOf } from "../../jobs";
import { byImportance, sourceOf, whenAdded } from "../../news";
import { addDays, dayInSentence, timeName, today } from "../../tasks";
import type { Book, Fitness, Habit, Job, Story } from "../../types";
import { Card, Comparison, MonthLine } from "../expenses/Overview";
import { EntryRow } from "../expenses/EntryRow";
import { Meter } from "../expenses/Meter";
import { inWeek, on, totalOf } from "../../fitness";
import { Eaten } from "../fitness/cards";
import { BriefcaseIcon, ClockIcon, FitnessIcon, ForwardIcon, HabitsIcon, NewsIcon, WalletIcon } from "../Icons";
import { Fit } from "./Fit";
import { HabitRow } from "../habits/HabitCard";
import { forToday, isDone } from "../../habits";
import { CompanyTile, StageIcon } from "../jobs/parts";
import { ImportanceBadge } from "../news/StoryCard";

const RECENT = 3;
/** At most, where there is room for more. */
const MOST = 20;
const JOBS_SHOWN = 4;

const go = (page: string) => () => { location.hash = page; };

/** The month so far. */
export function MoneyCard({ book, grows }: { book: Book; grows: boolean }) {
  const { month, currency, entries, previous, budgets } = book;
  const spent = sum(spentIn(entries));
  const budget = budgets[ALL];
  return (
    <Card title={`Spent in ${monthName(month)}`} icon={<WalletIcon />} more={{ label: "Expenses", go: go("expenses") }}>
      <p className="hero">{money(spent, currency)}</p>
      <Comparison book={book} />
      {spent > 0 || previous.length > 0 ? <MonthLine book={book} />
        : <p className="money-empty">Add what you spend, and see here how the month is going.</p>}
      {budget > 0 && <div className="dash-budget"><Meter spent={spent} budget={budget} currency={currency} daysLeft={daysIn(month) - Number(today().slice(8)) + 1} /></div>}
      {entries.length > 0 && (
        <>
          <h3>Latest</h3>
          <Fit min={RECENT} grows={grows}>{entries.slice(0, MOST).map((e) => <EntryRow key={e.id} entry={e} book={book} showDay onOpen={go("expenses")} />)}</Fit>
        </>
      )}
    </Card>
  );
}

/** Today's habits, to mark them right here. */
export function HabitsCard({ habits, onMark }: { habits: Habit[]; onMark: (habit: Habit, day: string, count: number) => void }) {
  const todays = forToday(habits);
  const open = () => { location.hash = "tasks/habits"; };
  const done = todays.filter((h) => isDone(h, today())).length;
  return (
    <Card title="Habits" icon={<HabitsIcon />} more={{ label: todays.length ? `${done} of ${todays.length} today` : "All", go: open }}>
      {todays.length ? <ul className="habit-rows">{todays.map((h) => <HabitRow key={h.id} habit={h} onMark={(day, count) => onMark(h, day, count)} onOpen={open} />)}</ul>
        : <p className="money-empty">Nothing left for today.</p>}
    </Card>
  );
}

/** What was eaten today, and the workouts of this week. */
export function FitnessCard({ fitness }: { fitness: Fitness }) {
  const done = inWeek(fitness.workouts, weekOf(today()));
  const last = done[0];
  return (
    <Card title="Fitness" icon={<FitnessIcon />} more={{ label: "Fitness", go: go("fitness") }}>
      <Eaten total={totalOf(on(fitness.food, today()))} goals={fitness.goals} />
      <p className="card-note">{done.length ? `${plural(done.length, "workout")} this week, the last one ${last.name}, ${dayInSentence(last.day)}` : "No workout yet this week"}</p>
    </Card>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Where your applications are, and what needs you or comes next. */
export function JobsCard({ jobs, grows }: { jobs: Job[]; grows: boolean }) {
  const more = { label: "Jobs", go: go("jobs") };
  if (!jobs.length) {
    return (
      <Card title="Applications" icon={<BriefcaseIcon />} more={more}>
        <p className="money-empty">Follow each company from applying to the offer. <button className="pill" onClick={more.go}>Add your first application</button></p>
      </Card>
    );
  }
  const now = today();
  const week = weekOf(now);
  const sentFrom = (from: string) => jobs.filter((j) => j.applied_on && j.applied_on >= from && j.applied_on < addDays(from, 7)).length;
  const [sent, before] = [sentFrom(week), sentFrom(addDays(week, -7))];
  const open = jobs.filter((j) => !isClosed(j));
  const quiet = open.filter((j) => quietDays(j) !== null).length;

  const needsYou = open.flatMap((job) => {
    if (eventIsOver(job)) return [{ job, text: `${eventName(job)}: how did it go?`, late: true }];
    const missed = coming(job).find((c) => c.type === "deadline" && c.day < now);
    return missed ? [{ job, text: `Last day was ${dayInSentence(missed.day)}`, late: true }] : [];
  });
  const ahead = open.flatMap((job) => (eventIsOver(job) ? [] : coming(job).filter((c) => c.type !== "reminder" && c.day >= now).slice(0, 1).map((c) => ({ ...c, job }))))
    .sort(byMoment).map(({ job, type, text, day, time }) => ({ job, text: `${type === "deadline" ? "Apply by" : text} ${dayInSentence(day)}${time ? `, ${timeName(time)}` : ""}`, late: false }));
  const important = [...needsYou, ...ahead];
  // Then the newest, so that there is always something to look at.
  const others = open.filter((j) => !important.some((i) => i.job === j))
    .sort((a, b) => (b.applied_on ?? b.created_at).localeCompare(a.applied_on ?? a.created_at))
    .map((job) => ({ job, text: [job.role, job.stage === "applied" && job.applied_on ? `applied ${dayInSentence(job.applied_on)}` : STAGES[job.stage].name].filter(Boolean).join(", "), late: false }));
  const rows = [...important, ...others].slice(0, MOST);

  return (
    <Card title="Applications" icon={<BriefcaseIcon />} more={more}>
      <p className="dash-figure"><strong>{open.length}</strong> open</p>
      <p className="compare">{plural(sent, "application")} this week, {before} last week</p>
      <ul className="stage-counts">
        {OPEN_STAGES.map((stage) => ({ stage, n: open.filter((j) => j.stage === stage).length })).filter(({ n }) => n > 0)
          .map(({ stage, n }) => <li key={stage}><StageIcon stage={stage} /><b>{n}</b>{STAGES[stage].name}</li>)}
      </ul>
      {rows.length > 0 && (
        <Fit min={Math.min(Math.max(important.length, RECENT), JOBS_SHOWN)} grows={grows}>
          {rows.map(({ job, text, late }) => (
            <li key={job.id}>
              <a className="entry" href={`#jobs/${job.id}`}>
                <CompanyTile company={job.company} />
                <span className="entry-text"><strong>{job.company}</strong><small className={late ? "late" : ""}>{text}</small></span>
              </a>
            </li>
          ))}
        </Fit>
      )}
      {quiet > 0 && <a className="dash-more" href="#jobs"><ClockIcon />{plural(quiet, "application")} quiet for two weeks<ForwardIcon /></a>}
    </Card>
  );
}

/** What you haven't seen yet, the most important first. */
export function NewsCard({ stories, shown, grows }: { stories: Story[]; shown: number; grows: boolean }) {
  const unseen = stories.filter((s) => !s.seen_at).sort(byImportance);
  let content: ReactNode = <p className="money-empty">{stories.length ? "You have seen every story. New ones from your bot appear here." : "Important news from your bot appears here."}</p>;
  if (unseen.length) {
    content = (
      <Fit min={shown} grows={grows}>
        {unseen.slice(0, MOST).map((story) => (
          <li key={story.id}>
            <a className="entry headline" href={`#news/${story.id}`}>
              <span className="entry-text">
                <strong>{story.title}</strong>
                <small><ImportanceBadge importance={story.importance} /><span>{[sourceOf(story), whenAdded(story)].filter(Boolean).join(" · ")}</span></small>
              </span>
              <ForwardIcon />
            </a>
          </li>
        ))}
      </Fit>
    );
  }
  return (
    <Card className="headlines" title="New stories" icon={<NewsIcon />}
      more={{ label: unseen.length ? `All ${unseen.length}` : "News", go: go("news") }}>{content}</Card>
  );
}
