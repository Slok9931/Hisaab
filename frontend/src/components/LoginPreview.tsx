import type { ReactNode } from "react";
import { BriefcaseIcon, CheckIcon, MealIcon, TasksIcon, WalletIcon } from "./Icons";

const TASKS = [
  { name: "Revise DBMS", when: "9:00", done: true },
  { name: "Buy groceries", when: "17:00", done: false },
  { name: "Gym", when: "18:30", done: false },
];
const SPENT = [["c-orange", 48], ["c-blue", 22], ["c-violet", 30]] as const;
/** What the message above them says. */
const ADDED = [["Lunch", "c-orange", 240], ["Auto", "c-blue", 85]] as const;
/** Lengths of 100 around the circle, with a little room between them. */
const EATEN = [["c-blue", 15], ["c-yellow", 34], ["c-magenta", 17]] as const;
const STAGES = 4;
const REACHED = 3;

const Card = ({ name, icon, title, children }: { name: string; icon: ReactNode; title: string; children: ReactNode }) => (
  <section className={`show-card show-${name}`}><h2>{icon}{title}</h2>{children}</section>
);

/** Made-up cards that show what is inside: what you tell the bot ends up on them. */
export function LoginPreview() {
  let at = 0;
  return (
    <div className="show">
      <p className="show-bubble mine">Lunch 240, auto 85</p>
      <p className="show-bubble">Saved both under today.</p>
      <Card name="money" icon={<WalletIcon />} title="Spent this month">
        <strong className="show-number">₹6,325</strong>
        <div className="show-bar">{SPENT.map(([colour, share]) => <i key={colour} className={colour} style={{ flexGrow: share }} />)}</div>
        <ul className="show-key">{ADDED.map(([name, colour, amount]) => <li key={name} className={colour}>{name}<b>₹{amount}</b></li>)}</ul>
      </Card>
      <Card name="food" icon={<MealIcon />} title="Eaten">
        <div className="show-ring">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="41" />
            {EATEN.map(([colour, long]) => {
              const start = at;
              at += long;
              return <circle key={colour} className={colour} cx="50" cy="50" r="41" pathLength="100" strokeDasharray={`${long - 1.2} 100`} strokeDashoffset={-start} />;
            })}
          </svg>
          <p><strong>1,450</strong><small>of 2,200 kcal</small></p>
        </div>
      </Card>
      <Card name="today" icon={<TasksIcon />} title="Today">
        <ul className="show-tasks">
          {TASKS.map(({ name, when, done }) => (
            <li key={name} className={done ? "ticked" : ""}><i>{done && <CheckIcon />}</i><span>{name}</span><small>{when}</small></li>
          ))}
        </ul>
      </Card>
      <Card name="job" icon={<BriefcaseIcon />} title="Acme">
        <p>Product designer</p>
        <strong>Interview on Monday</strong>
        <div className="show-stages">{Array.from({ length: STAGES }, (_, i) => <i key={i} className={i < REACHED ? "reached" : ""} />)}</div>
      </Card>
    </div>
  );
}
