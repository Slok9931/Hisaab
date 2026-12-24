import { IMPORTANCE, sourceOf, whenAdded } from "../../news";
import type { Importance, Story } from "../../types";
import { CheckIcon, FlagIcon, MinusIcon, OverdueIcon, SavedIcon, UndoIcon } from "../Icons";

const ICONS = { high: <OverdueIcon />, medium: <FlagIcon />, low: <MinusIcon /> };

/** How important a story is, in words, colour and shape. */
export const ImportanceBadge = ({ importance }: { importance: Importance }) => (
  <span className={`stage-badge c-${IMPORTANCE[importance].colour}`} title={IMPORTANCE[importance].means}>
    {ICONS[importance]}{IMPORTANCE[importance].name}
  </span>
);

export function StoryCard({ story, active, onOpen, onSeen, onSaved }: {
  story: Story;
  active: boolean;
  onOpen: () => void;
  onSeen: (seen: boolean) => void;
  onSaved: (saved: boolean) => void;
}) {
  const seen = !!story.seen_at;
  const source = sourceOf(story);
  return (
    <li className={`story${active ? " active" : ""}${seen ? " seen" : ""}`}>
      <button className="story-open" onClick={onOpen}>
        <span className="story-top">
          <ImportanceBadge importance={story.importance} />
          {story.topic && <span className="story-topic">{story.topic}</span>}
          {!seen && <i className="new-dot"><span className="sr-only">Not seen yet</span></i>}
        </span>
        <strong>{story.title}</strong>
        {(story.what || story.why) && <span className="story-text">{story.what || story.why}</span>}
        <small>{source && <b>{source}</b>}{whenAdded(story)}</small>
      </button>
      <div className="story-tools">
        <button className="icon-button" onClick={() => onSeen(!seen)} aria-label={seen ? "Mark as not seen" : "Mark as seen"} title={seen ? "Mark as not seen" : "Mark as seen"}>
          {seen ? <UndoIcon /> : <CheckIcon />}
        </button>
        <button className={story.saved ? "icon-button saved" : "icon-button"} aria-pressed={story.saved} onClick={() => onSaved(!story.saved)} aria-label="Save for later" title="Save for later"><SavedIcon /></button>
      </div>
    </li>
  );
}
