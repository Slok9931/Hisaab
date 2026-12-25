import { useState, type ReactNode } from "react";
import { money } from "../../expenses";
import { STAGES } from "../../jobs";
import { useBot } from "../../hooks/useBot";
import { isEmpty, isSunday, isWaiting, latestWeek, MOST_WEEKS, weekName } from "../../review";
import { timeName, weekdayName, weekdayOf } from "../../tasks";
import type { Review } from "../../types";
import { BotAvatar } from "../BotAvatar";
import { BackIcon, BriefcaseIcon, CheckIcon, ExpandIcon, ForwardIcon, HabitsIcon, NotebookIcon, OverdueIcon, RetryIcon, TargetIcon, TasksIcon, UpcomingIcon, WalletIcon } from "../Icons";
import { StageIcon } from "../jobs/parts";

const CATEGORIES = 4;
const ANSWERS = 5;
const PORTALS = 4;
const AHEAD = 6;
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

interface Actions {
  ask: () => void;
  setAutomatic: (on: boolean) => void;
}

/** What the bot wrote about the week, or how to get it to. */
function Note({ review, connect, actions }: { review: Review; connect: boolean; actions: Actions }) {
  const { name } = useBot();
  const waiting = isWaiting(review);
  if (review.note) {
    const { headline, text, well, slipped, next } = review.note;
    const latest = review.week === latestWeek();
    return (
      <div className="review-note">
        <BotAvatar />
        <div>
          <small>{name}</small>
          {headline && <h3>{headline}</h3>}
          {text && <p>{text}</p>}
          {(well || slipped) && (
            <dl>
              {well && <div className="well"><dt><CheckIcon />Went well</dt><dd>{well}</dd></div>}
              {slipped && <div className="slipped"><dt><OverdueIcon />Slipped</dt><dd>{slipped}</dd></div>}
            </dl>
          )}
          {next.length > 0 && <><h4><TargetIcon />{isSunday() || !latest ? "Next week" : "This week"}</h4><ul>{next.map((step, i) => <li key={i}>{step}</li>)}</ul></>}
          {waiting ? <small role="status">Writing a new one…</small> : !connect && <button onClick={actions.ask}><RetryIcon />Ask again</button>}
        </div>
      </div>
    );
  }
  return (
    <div className="review-note">
      <BotAvatar />
      <div>
        {waiting ? <p role="status">{name} is reading your week. The note appears here.</p>
          : connect ? <><p>Connect your Telegram, and {name} can tell you what to make of this week.</p><a className="pill" href="#chat">Connect</a></>
          : <>
            <p>What does {name} make of this week?</p>
            <small>Sends these figures to your chat: spending by category, companies and portals, habits, and what is due.</small>
            <button className="pill" onClick={actions.ask}>Ask {name}</button>
          </>}
      </div>
    </div>
  );
}

const Figure = ({ icon, value, name, children }: { icon: ReactNode; value: ReactNode; name: string; children?: ReactNode }) => (
  <li>{icon}<strong>{value}</strong><span>{name}</span><small>{children}</small></li>
);

function Details({ review }: { review: Review }) {
  const { currency, categories, answers, portals, habits, ahead } = review;
  const most = Math.max(...categories.map((c) => c.amount), 1);
  const spent = categories.filter((c) => c.amount > 0).slice(0, CATEGORIES);
  const missing = answers.length - ANSWERS;
  return (
    <div className="review-details">
      {spent.length > 0 && (
        <section>
          <h3><WalletIcon />Where it went</h3>
          <ul className="review-spent">
            {spent.map((c) => (
              <li key={c.id} className={`c-${c.colour}`}>
                <span>{c.name}</span>
                <b>{money(c.amount, currency)}</b>
                <i><i style={{ width: `${(c.amount / most) * 100}%` }} /></i>
                <small>{c.before ? `${money(c.before, currency)} the week before` : "Nothing the week before"}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {habits.length > 0 && (
        <section>
          <h3><HabitsIcon />Habits kept</h3>
          <table className="review-habits">
            <thead><tr><th><span className="sr-only">Habit</span></th>{WEEKDAYS.map((d) => <th key={d} scope="col"><abbr title={weekdayName(d, "long")}>{weekdayName(d, "narrow")}</abbr></th>)}<th><span className="sr-only">Kept</span></th></tr></thead>
            <tbody>
              {habits.map((h) => (
                <tr key={h.id} className={`c-${h.colour}`}>
                  <th scope="row">{h.name}</th>
                  {h.days.map((done, i) => <td key={i}><i className={done ? "done" : ""} role="img" aria-label={done ? "Done" : "Not done"} /></td>)}
                  <td>{h.kept}/{h.of}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {answers.length > 0 && (
        <section>
          <h3><BriefcaseIcon />Came back to you</h3>
          <ul className="entries">
            {answers.slice(0, ANSWERS).map((a) => (
              <li key={a.id}><a className="entry" href={`#jobs/${a.id}`}><StageIcon stage={a.stage} /><span className="entry-text"><strong>{a.company}</strong><small>{STAGES[a.stage].name}</small></span></a></li>
            ))}
          </ul>
          {missing > 0 && <a className="dash-more" href="#jobs">{missing} more in Jobs<ForwardIcon /></a>}
        </section>
      )}
      {portals.length > 0 && (
        <section>
          <h3><BriefcaseIcon />Portals, over all applications</h3>
          <ul className="review-portals">
            {portals.slice(0, PORTALS).map((p) => (
              <li key={p.name}><span>{p.name}</span><small>{p.sent} sent, <b>{p.answered}</b> got further</small></li>
            ))}
          </ul>
        </section>
      )}
      {ahead.length > 0 && (
        <section>
          <h3><UpcomingIcon />Due {isSunday() ? "next" : "this"} week</h3>
          <ul className="review-ahead">
            {ahead.slice(0, AHEAD).map((a) => (
              <li key={a.kind + a.id + a.detail}>
                <a href={a.kind === "task" ? `#tasks/${a.id}` : a.kind === "job" ? `#jobs/${a.id}` : "#expenses"}>
                  <time dateTime={a.day}>{weekdayName(weekdayOf(a.day))} <b>{Number(a.day.slice(8))}</b></time>
                  <span><strong>{a.title}</strong>{a.detail && <small>{a.detail}</small>}{a.times > 1 && <small>On {a.times} days</small>}</span>
                  {a.amount ? <span>{a.income && "+"}{money(a.amount, currency)}</span> : a.time && <span>{timeName(a.time)}</span>}
                </a>
              </li>
            ))}
          </ul>
          {ahead.length > AHEAD && <a className="dash-more" href="#tasks">{ahead.length - AHEAD} more that week<ForwardIcon /></a>}
        </section>
      )}
    </div>
  );
}

/** A week in figures, with the bot's note about it. */
export function ReviewCard({ review, back, onBack, connect, compact, actions }: {
  /** Null while it is loading. */
  review: Review | null;
  /** How many weeks before the latest one. */
  back: number;
  onBack: (back: number) => void;
  /** Whether Telegram isn't connected yet. */
  connect: boolean;
  /** Whether the details wait behind a button. */
  compact: boolean;
  actions: Actions;
}) {
  const [open, setOpen] = useState(false);
  const whole = !compact || open;
  const { name } = useBot();
  const kept = review?.habits.reduce((n, h) => n + h.kept, 0) ?? 0;
  const of = review?.habits.reduce((n, h) => n + h.of, 0) ?? 0;
  const difference = review ? review.spent - review.spent_before : 0;
  const empty = review && isEmpty(review);

  return (
    <section className="money-card review" aria-label="Your week in review">
      <header>
        <h2><NotebookIcon />Your week in review</h2>
        <div className="review-weeks">
          <button className="icon-button" aria-label="The week before" disabled={back >= MOST_WEEKS} onClick={() => onBack(back + 1)}><BackIcon /></button>
          <span aria-live="polite">{review ? weekName(review.week) : "…"}</span>
          <button className="icon-button" aria-label="The week after" disabled={back === 0} onClick={() => onBack(back - 1)}><ForwardIcon /></button>
        </div>
      </header>
      {!review ? <div className="skeleton" role="status" aria-label="Loading that week"><i /><i /><i /></div> : (
        <>
          <div className="review-top">
            {empty && !review.note ? <p className="money-empty">Nothing was recorded this week. What you spend, apply for and finish is added up here.</p>
              : <Note review={review} connect={connect} actions={actions} />}
            {!empty && (
              <ul className="review-figures">
                <Figure icon={<WalletIcon />} value={money(review.spent, review.currency)} name="spent">
                  {!review.spent_before ? "Nothing the week before" : difference === 0 ? "The same as before"
                    : <><b className={difference > 0 ? "more" : "less"}>{difference > 0 ? "↑" : "↓"} {money(Math.abs(difference), review.currency)}</b> {difference > 0 ? "more" : "less"}</>}
                </Figure>
                <Figure icon={<BriefcaseIcon />} value={review.applied} name={review.applied === 1 ? "application" : "applications"}>{review.answers.length} came back</Figure>
                <Figure icon={<HabitsIcon />} value={of ? <>{kept}<em>/{of}</em></> : "–"} name="habits kept">{of ? `${Math.round((kept / of) * 100)}%` : "None yet"}</Figure>
                <Figure icon={<TasksIcon />} value={review.tasks_done} name={review.tasks_done === 1 ? "task done" : "tasks done"}>
                  {review.tasks_late ? <b className="more">{review.tasks_late} overdue</b> : `${review.tasks_done_before} the week before`}
                </Figure>
              </ul>
            )}
          </div>
          {compact && <button className="review-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Less" : "Details"}<ExpandIcon /></button>}
          {whole && <Details review={review} />}
          {!connect && (whole || !review.automatic) && (
            <button className="review-auto" role="switch" aria-checked={review.automatic} onClick={() => actions.setAutomatic(!review.automatic)}>
              <span><strong>Every Sunday at 7 am</strong><small>{review.automatic ? `${name} gets your figures and writes the note` : `Send ${name} your figures by itself`}</small></span>
              <i className="toggle" aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </section>
  );
}
