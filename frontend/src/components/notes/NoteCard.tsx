import { linesOf, nameOf } from "../../notes";
import { dayName, toDay } from "../../tasks";
import type { NoteLine, NoteSummary } from "../../types";
import { CheckIcon, PinIcon } from "../Icons";

function mark({ kind, number }: NoteLine) {
  if (kind === "done") return <i className="box"><CheckIcon /></i>;
  if (kind === "todo") return <i className="box" />;
  if (kind === "bullet") return <i className="point" />;
  if (kind === "number") return <i className="count">{number}.</i>;
  return null;
}

export function NoteCard({ note, active, onOpen, onPin }: { note: NoteSummary; active: boolean; onOpen: () => void; onPin?: () => void }) {
  const name = nameOf(note);
  const lines = linesOf(note);
  return (
    <li className={`note-card${active ? " active" : ""}${note.colour ? ` coloured c-${note.colour}` : ""}`}>
      <button className="note-open" onClick={onOpen} aria-current={active || undefined}>
        <strong>{name}</strong>
        {lines.length > 0 && (
          <span className="note-preview">
            {lines.map((line, i) => (
              <span key={i} className={`note-line is-${line.kind}`} style={line.depth ? { paddingLeft: line.depth * 16 } : undefined}>{mark(line)}<span>{line.text}</span></span>
            ))}
          </span>
        )}
        {note.labels.length > 0 && (
          <span className="note-card-labels">
            {note.labels.slice(0, 3).map((label) => <span key={label} className="note-label">{label}</span>)}
            {note.labels.length > 3 && <span className="note-label">+{note.labels.length - 3}</span>}
          </span>
        )}
        <span className="note-meta">
          <span>{dayName(toDay(new Date(note.trashed_at ?? note.edited_at)))}</span>
          {note.todo > 0 && (
            <span className="note-checks" title={`${note.done} of ${note.todo} checked`}>
              <i><i style={{ width: `${(note.done / note.todo) * 100}%` }} /></i>{note.done}/{note.todo}
            </span>
          )}
        </span>
      </button>
      {onPin && (
        <button className={note.pinned ? "icon-button note-pin on" : "icon-button note-pin"} aria-label={`${note.pinned ? "Unpin" : "Pin"} ${name}`} title={note.pinned ? "Unpin" : "Pin"} onClick={onPin}><PinIcon /></button>
      )}
    </li>
  );
}
