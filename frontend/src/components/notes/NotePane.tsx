import { lazy, Suspense, useRef, useState, type FormEvent } from "react";
import { useNote } from "../../hooks/useNotes";
import { useSliding } from "../../hooks/useSliding";
import { EMPTY, nameOf } from "../../notes";
import { useAppDispatch } from "../../store";
import { editNote, settle } from "../../store/saver";
import { dayName, timeName, toDay } from "../../tasks";
import type { NoteFields, NoteSummary } from "../../types";
import {
  BackIcon, CheckIcon, CloseIcon, CopyIcon, DownloadIcon, MoreIcon, PaletteIcon, PinIcon, PlusIcon, PrintIcon, RetryIcon, TagIcon, TrashIcon, UnpinIcon, WarningIcon,
} from "../Icons";
import { Popover, usePopover } from "../Popover";
import { COLOURS } from "../ui/CategoryIcon";
import { Growing } from "../ui/Growing";
import type { NoteTools } from "./NoteEditor";

const load = () => import("./NoteEditor");
const NoteEditor = lazy(load);
/** So that it is there when you open the first note. */
export const prepareEditor = () => void load().catch(() => undefined);

const MOST_LABELS = 10;

function Labels({ chosen, known, onChange }: { chosen: string[]; known: string[]; onChange: (labels: string[]) => void }) {
  const [name, setName] = useState("");
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const has = (label: string) => chosen.some((l) => same(l, label));
  const toggle = (label: string) => onChange(has(label) ? chosen.filter((l) => !same(l, label)) : [...chosen, label]);
  const full = chosen.length >= MOST_LABELS;
  const typed = name.trim().replace(/^#+/, "").trim().replace(/\s+/g, " ");
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!typed || full) return;
    setName("");
    if (!has(typed)) onChange([...chosen, known.find((l) => same(l, typed)) ?? typed]);
  };
  const all = [...chosen, ...known.filter((l) => !has(l))].filter((l) => l.toLowerCase().includes(typed.toLowerCase()));
  return (
    <div className="picker note-labels">
      <form onSubmit={add}>
        <input data-focus autoFocus value={name} maxLength={30} placeholder="New label, such as College" aria-label="New label" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="pill" disabled={!typed || full}>Add</button>
      </form>
      <div className="options" role="group" aria-label="Labels">
        {all.map((label) => (
          <button key={label} type="button" role="checkbox" aria-checked={has(label)} disabled={full && !has(label)} onClick={() => toggle(label)}><TagIcon /><span>{label}</span>{has(label) && <CheckIcon />}</button>
        ))}
      </div>
      {full && <p className="picker-note">A note can have {MOST_LABELS} labels</p>}
    </div>
  );
}

const time = (moment: string) => {
  const at = new Date(moment);
  return `${dayName(toDay(at))}, ${timeName(`${at.getHours()}:${at.getMinutes()}`)}`;
};

function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "Note"}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** One note to write in. */
export function NotePane({ id, summary, labels, arrives, onClose, onDuplicate, onTrash, onRemove, onToast }: {
  id: string;
  /** Not there until something is written in a new note. */
  summary?: NoteSummary;
  /** Every label there is. */
  labels: string[];
  /** Whether no other note was open before. */
  arrives: boolean;
  onClose: () => void;
  onDuplicate: (fields: NoteFields) => void;
  onTrash: () => void;
  onRemove: () => void;
  onToast: (text: string) => void;
}) {
  const dispatch = useAppDispatch();
  const { note, status, old, problem, load } = useNote(id);
  const [fresh] = useState(note?.version === 0 && !summary);
  const pane = useRef<HTMLElement>(null);
  const slides = useSliding(pane, arrives);
  const tools = useRef<NoteTools>(null);
  const menu = usePopover();
  const [part, setPart] = useState<"menu" | "colour" | "labels">("menu");
  const change = (fields: NoteFields) => dispatch(editNote(id, fields));
  const trashed = !!summary?.trashed_at;
  const pinned = !!summary?.pinned;
  const markdown = () => [note?.title && `# ${note.title}`, tools.current?.markdown()].filter(Boolean).join("\n\n");
  const copy = async (text: string) => {
    menu.close();
    await navigator.clipboard.writeText(text).then(() => onToast("Copied"), () => onToast("Your browser didn't allow copying"));
  };
  const openPart = (name: typeof part) => (event: { currentTarget: HTMLElement }) => { setPart(name); menu.trigger.onClick(event); };

  return (
    <section ref={pane} className={`note-pane${slides ? " arriving" : ""}${summary?.colour ? ` coloured c-${summary.colour}` : ""}`} aria-label={summary ? nameOf(summary) : "New note"}>
      <header className="note-bar">
        <button className="icon-button" onClick={onClose} aria-label="Back to all notes" title="Back to all notes"><BackIcon /></button>
        <span className={`note-status ${status?.state ?? ""}`} role="status">
          {status?.state === "saving" ? "Saving…" : status ? <><WarningIcon />{status.message ?? "Not saved"}</> : summary?.version ? "Saved" : ""}
        </span>
        {trashed ? (
          <>
            <button className="pill" onClick={() => { change({ trashed: false }); onToast("Taken out of the trash"); }}>Take out of the trash</button>
            <button className="icon-button" onClick={onRemove} aria-label="Delete for good" title="Delete for good"><TrashIcon /></button>
          </>
        ) : note && (
          <>
            <button className={pinned ? "icon-button on" : "icon-button"} aria-pressed={pinned} aria-label="Pin" title={pinned ? "Unpin" : "Pin"} onClick={() => change({ pinned: !pinned })}>{pinned ? <UnpinIcon /> : <PinIcon />}</button>
            <button className="icon-button wide-only" {...menu.trigger} onClick={openPart("labels")} aria-label="Labels" title="Labels"><TagIcon /></button>
            <button className="icon-button wide-only" {...menu.trigger} onClick={openPart("colour")} aria-label="Colour" title="Colour"><PaletteIcon /></button>
            <button className="icon-button" {...menu.trigger} onClick={openPart("menu")} aria-label="More" title="More"><MoreIcon /></button>
          </>
        )}
      </header>

      {status?.state === "conflict" && (
        <div className="note-conflict" role="alert">
          <WarningIcon /><p>This note was also changed on another device. Which one do you want to keep?</p>
          <button className="pill" onClick={() => dispatch(settle(id, "mine"))}>This one</button>
          <button className="pill" onClick={() => dispatch(settle(id, "theirs"))}>The other one</button>
        </div>
      )}

      {!note ? (problem ? (
        <div className="empty-tasks">
          <span><WarningIcon /></span>
          <h2>{problem === "gone" ? "This note is gone" : "Can't open this note"}</h2>
          <p>{problem === "gone" ? "It was deleted, or never saved." : "You appear to be offline."}</p>
          <button className="pill" onClick={problem === "gone" ? onClose : () => void load()}>{problem === "gone" ? "All notes" : <><RetryIcon /> Try again</>}</button>
        </div>
      ) : <div className="note-scroll"><div className="skeleton" role="status" aria-label="Opening the note"><i /><i /></div></div>) : (
        <div className="note-scroll">
          <div className="note-page">
            <fieldset disabled={trashed || old}>
              <Growing className="note-title" value={note.title} placeholder="Title" maxLength={300} autoFocus={fresh}
                onChange={(title) => change({ title: title.replace(/\n/g, " ") })}
                onKeyDown={(e) => { if (e.key === "Enter" || (e.key === "ArrowDown" && !e.shiftKey)) { if (e.nativeEvent.isComposing) return; e.preventDefault(); tools.current?.focus(); } }} />
            </fieldset>
            {!!summary?.labels.length && <p className="note-tags">{summary.labels.map((l) => <button key={l} className="note-label" disabled={trashed} {...menu.trigger} onClick={openPart("labels")}>{l}</button>)}</p>}
            <Suspense fallback={<div className="skeleton" role="status" aria-label="Opening the note"><i /><i /></div>}>
              <NoteEditor key={id} content={note.content ?? EMPTY} stamp={note.stamp} editable={!trashed && !old} blank={!note.title && fresh} tools={tools}
                footer={summary && <><span title={`Made ${time(summary.created_at)}`}>Changed {time(summary.edited_at).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}</span></>}
                onChange={(content) => change({ content })} onTemplate={(title) => { change({ title }); document.querySelector<HTMLElement>(".note-title")?.focus(); }} />
            </Suspense>
          </div>
        </div>
      )}

      {menu.anchor && (
        <Popover key={part} anchor={menu.anchor} label={part === "labels" ? "Labels" : part === "colour" ? "Colour" : "This note"} onClose={menu.close}>
          {part === "labels" ? <Labels chosen={summary?.labels ?? []} known={labels} onChange={(l) => change({ labels: l })} />
            : part === "colour" ? (
              <div className="picker note-colours">
                <span className="menu-title">Colour of the note</span>
                <div className="swatches" role="radiogroup" aria-label="Colour">
                  <button type="button" role="radio" className="none" aria-checked={!summary?.colour} aria-label="no colour" onClick={() => { menu.close(); change({ colour: null }); }}><CloseIcon /></button>
                  {COLOURS.map((c) => <button key={c} type="button" role="radio" className={`c-${c}`} aria-checked={c === summary?.colour} aria-label={c} onClick={() => { menu.close(); change({ colour: c }); }}><CheckIcon /></button>)}
                </div>
              </div>
            ) : (
              <div className="menu-items plain-menu">
                <button className="narrow-only" onClick={() => setPart("labels")}><TagIcon /> Labels</button>
                <button className="narrow-only" onClick={() => setPart("colour")}><PaletteIcon /> Colour</button>
                <button onClick={() => { menu.close(); onDuplicate({ title: note?.title ? `${note.title} (copy)`.slice(0, 300) : "", content: note?.content, labels: summary?.labels, colour: summary?.colour }); }}><PlusIcon /> Make a copy</button>
                <button onClick={() => void copy([note?.title, tools.current?.text()].filter(Boolean).join("\n\n"))}><CopyIcon /> Copy the text</button>
                <button onClick={() => void copy(markdown())}><CopyIcon /> Copy as Markdown</button>
                <button onClick={() => { menu.close(); download(summary ? nameOf(summary) : "Note", markdown()); }}><DownloadIcon /> Download</button>
                <button onClick={() => { menu.close(); setTimeout(() => print(), 300); }}><PrintIcon /> Print or save as PDF</button>
                {summary && <button className="danger" onClick={() => { menu.close(); onTrash(); }}><TrashIcon /> Move to the trash</button>}
              </div>
            )}
        </Popover>
      )}
    </section>
  );
}
