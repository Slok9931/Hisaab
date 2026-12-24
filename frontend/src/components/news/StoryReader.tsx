import { useLayoutEffect, useRef, type ReactNode } from "react";
import { dayOf, IMPORTANCE, sourceOf, whenAdded } from "../../news";
import { dayName } from "../../tasks";
import type { Story } from "../../types";
import {
  BackIcon, CalendarIcon, CloseIcon, FlagIcon, ForwardIcon, InfoIcon, LinkOutIcon, NewsIcon, SavedIcon, TargetIcon, TrashIcon, UndoIcon, WebsiteIcon,
} from "../Icons";
import { linkify } from "../RichText";
import { ImportanceBadge } from "./StoryCard";

const Part = ({ icon, name, children }: { icon: ReactNode; name: string; children: ReactNode }) => (
  <section className="story-part"><h3>{icon}{name}</h3><div>{children}</div></section>
);

/** One story in full. */
export function StoryReader({ story, onClose, onBefore, onAfter, onUnsee, onSaved, onRemove }: {
  story: Story;
  onClose: () => void;
  /** Missing at the first and last one. */
  onBefore?: () => void;
  onAfter?: () => void;
  onUnsee: () => void;
  onSaved: (saved: boolean) => void;
  onRemove: () => void;
}) {
  const top = useRef<HTMLElement>(null);
  // The next story starts at its beginning.
  useLayoutEffect(() => { top.current!.closest(".editor-panel, .sheet-body, .sheet")?.scrollTo(0, 0); }, [story.id]);
  const source = sourceOf(story);
  return (
    <article className="story-reader" ref={top}>
      <header>
        <button className="icon-button" onClick={onBefore} disabled={!onBefore} aria-label="Previous story"><BackIcon /></button>
        <button className="icon-button" onClick={onAfter} disabled={!onAfter} aria-label="Next story"><ForwardIcon /></button>
        <span />
        <button className={story.saved ? "icon-button saved" : "icon-button"} aria-pressed={story.saved} onClick={() => onSaved(!story.saved)} aria-label="Save for later" title="Save for later"><SavedIcon /></button>
        <button className="icon-button" onClick={onUnsee} aria-label="Mark as not seen" title="Mark as not seen"><UndoIcon /></button>
        <button className="icon-button" onClick={onRemove} aria-label="Delete" title="Delete"><TrashIcon /></button>
        <button className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </header>
      {story.topic && <p className="story-topic">{story.topic}</p>}
      <h2>{story.title}</h2>
      {story.what && <Part icon={<NewsIcon />} name="What happened">{linkify(story.what)}</Part>}
      {story.why && <Part icon={<TargetIcon />} name="Why it matters">{linkify(story.why)}</Part>}
      <dl className="story-facts">
        <div><dt><FlagIcon />Importance</dt><dd><ImportanceBadge importance={story.importance} /><small>{IMPORTANCE[story.importance].means}</small></dd></div>
        <div><dt><WebsiteIcon />From</dt><dd>{source || "Your bot didn't say"}</dd></div>
        <div><dt><CalendarIcon />Date</dt><dd>{dayName(dayOf(story))}</dd></div>
        <div><dt><InfoIcon />Added</dt><dd>{whenAdded(story)}</dd></div>
      </dl>
      {story.url && <a className="primary-button" href={story.url} target="_blank" rel="noreferrer noopener">Read the full story <LinkOutIcon /></a>}
    </article>
  );
}
