import { nameOf } from "../../notes";
import { dayName, toDay } from "../../tasks";
import type { NoteSummary } from "../../types";
import { PinIcon, UnpinIcon } from "../Icons";
import { Ring } from "../ui/Ring";

export function NoteCard({ note, active, onOpen, onPin }: { note: NoteSummary; active: boolean; onOpen: () => void; onPin?: () => void }) {
  const name = nameOf(note);
  // Without a title, the first line is shown as one.
  const text = note.title ? note.preview : note.preview.split("\n").slice(1).join("\n");
  return (
    <li className={`note-card${active ? " active" : ""}${note.colour ? ` coloured c-${note.colour}` : ""}`}>
      <button className="note-open" onClick={onOpen} aria-current={active || undefined}>
        <strong>{name}</strong>
        {text && <span className="note-preview">{text}</span>}
        <span className="note-meta">
          {note.todo > 0 && <span title={`${note.done} of ${note.todo} checked`}><Ring done={note.done} total={note.todo} />{note.done}/{note.todo}</span>}
          <span>{dayName(toDay(new Date(note.trashed_at ?? note.edited_at)))}</span>
          {note.labels.slice(0, 3).map((label) => <span key={label} className="note-label">{label}</span>)}
        </span>
      </button>
      {onPin && (
        <button className={note.pinned ? "icon-button note-pin on" : "icon-button note-pin"} aria-label={`${note.pinned ? "Unpin" : "Pin"} ${name}`} title={note.pinned ? "Unpin" : "Pin"} onClick={onPin}>
          {note.pinned ? <UnpinIcon /> : <PinIcon />}
        </button>
      )}
    </li>
  );
}
