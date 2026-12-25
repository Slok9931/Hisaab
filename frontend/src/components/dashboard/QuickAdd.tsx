import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { findCategory, money, readLine as readEntry, symbolOf } from "../../expenses";
import { readLine as readJob } from "../../jobs";
import { dayInSentence, today } from "../../tasks";
import type { Book, EntryFields, JobFields } from "../../types";
import { BriefcaseIcon, TasksIcon, WalletIcon } from "../Icons";
import { StageBadge } from "../jobs/parts";
import { CategoryIcon } from "../ui/CategoryIcon";

const KINDS = {
  task: { name: "Task", icon: <TasksIcon /> },
  expense: { name: "Expense", icon: <WalletIcon /> },
  job: { name: "Job", icon: <BriefcaseIcon /> },
};
type Kind = keyof typeof KINDS;

/** Each resolves to whether it was saved. */
export interface Adding {
  task: (title: string) => Promise<boolean>;
  expense: (fields: EntryFields) => Promise<boolean>;
  job: (fields: JobFields) => Promise<boolean>;
}

/** One line for a task, an expense or a job. */
export function QuickAdd({ day, book, adding, onSent }: {
  /** The day a task is for. */
  day: string;
  book: Book | null;
  adding: Adding;
  onSent?: () => void;
}) {
  const [kind, setKind] = useState<Kind>("task");
  const [line, setLine] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const text = line.trim();
  const entry = kind === "expense" && book && text ? readEntry(text, book) : null;
  const job = kind === "job" && text ? readJob(text) : null;
  const ready = kind === "task" ? !!text : !!(entry || job);

  const choose = (next: Kind) => { setKind(next); input.current?.focus(); };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const typed = line;
    setLine("");
    onSent?.();
    if (!(await (entry ? adding.expense(entry) : job ? adding.job(job) : adding.task(text)))) setLine(typed);
  };

  let read: ReactNode = null;
  if (entry && book) {
    const category = findCategory(book.categories, entry.category);
    read = <><CategoryIcon category={category} /><b>{entry.kind === "income" && "+"}{money(entry.amount, book.currency)}</b>
      <span>{category.name}{entry.day !== today() && `, ${dayInSentence(entry.day)}`}</span></>;
  } else if (job) {
    read = <><StageBadge stage={job.stage} /><b>{job.company}</b>
      <span>{[job.role, job.pay, job.deadline && `by ${dayInSentence(job.deadline)}`].filter(Boolean).join(", ")}</span></>;
  } else if (kind === "expense" && text) read = book ? `Start with the amount in ${symbolOf(book.currency)}` : "Your expenses are still loading";

  const placeholder = {
    task: `Add a task for ${dayInSentence(day)}`,
    expense: "“250 lunch by card”",
    job: "“Infosys SDE by 5 Jan”",
  }[kind];

  return (
    <form className="dash-add" onSubmit={send}>
      <div className="add-kinds" role="radiogroup" aria-label="What to add">
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={k === kind} onClick={() => choose(k)}>{KINDS[k].icon}{KINDS[k].name}</button>
        ))}
      </div>
      <input ref={input} data-focus value={line} maxLength={kind === "expense" ? 250 : 400} placeholder={placeholder} aria-label={`Add: ${KINDS[kind].name}`}
        enterKeyHint="done" onChange={(e) => setLine(e.target.value)} />
      {read && <span className="read" aria-live="polite">{read}</span>}
      <button type="submit" className="pill" disabled={!ready}>Add</button>
    </form>
  );
}
