import { useState, type ReactNode } from "react";
import { TOPIC_IDS, TOPICS, type TopicId } from "../topics";
import { BriefcaseIcon, NotebookIcon, TasksIcon, WalletIcon } from "./Icons";

export const TOPIC_ICONS: Record<TopicId, ReactNode> = {
  task: <TasksIcon />, expense: <WalletIcon />, job: <BriefcaseIcon />, note: <NotebookIcon />,
};

/** Chips above the text field. Pressing the chosen one again lets go of it. */
export function TopicChips({ value, onPick }: { value: TopicId | null; onPick: (topic: TopicId | null) => void }) {
  return (
    <div className="topics" role="group" aria-label="What this message is about">
      {TOPIC_IDS.map((id) => (
        <button key={id} type="button" aria-pressed={id === value} onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(id === value ? null : id)}>
          {TOPIC_ICONS[id]}{TOPICS[id].name}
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
