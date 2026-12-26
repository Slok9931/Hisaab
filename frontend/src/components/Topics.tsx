import { useEffect, useRef, useState, type ReactNode } from "react";
import { TOPIC_IDS, TOPICS, type TopicId } from "../topics";
import { BriefcaseIcon, FitnessIcon, MealIcon, NotebookIcon, TasksIcon, WalletIcon } from "./Icons";

export const TOPIC_ICONS: Record<TopicId, ReactNode> = {
  task: <TasksIcon />, expense: <WalletIcon />, job: <BriefcaseIcon />, note: <NotebookIcon />,
  gym: <FitnessIcon />, diet: <MealIcon />,
};
export const TOPIC_COLOURS: Record<TopicId, string> = {
  task: "c-blue", expense: "c-orange", job: "c-violet", note: "c-yellow", gym: "c-red", diet: "c-green",
};

/** Chips under the text. Pressing the chosen one again lets go of it. Phones only name the chosen one. */
export function TopicChips({ value, onPick }: { value: TopicId | null; onPick: (topic: TopicId | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [value]);
  return (
    <div className="topics" ref={row} role="group" aria-label="What this message is about">
      {TOPIC_IDS.map((id) => (
        <button key={id} type="button" className={TOPIC_COLOURS[id]} aria-pressed={id === value} aria-label={TOPICS[id].name} title={TOPICS[id].name} onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(id === value ? null : id)}>
          {TOPIC_ICONS[id]}<span>{TOPICS[id].name}</span>
        </button>
      ))}
    </div>
  );
}

/** Marks a sent message with its topic. Pressing it shows what the bot was told. */
export function TopicLabel({ topic, prompt }: { topic: TopicId; prompt: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="topic-label">
      <button type="button" aria-expanded={open} title="What the bot was told" onClick={() => setOpen(!open)}>
        {TOPIC_ICONS[topic]}{TOPICS[topic].name}
      </button>
      {open && <p>{prompt}</p>}
    </div>
  );
}
