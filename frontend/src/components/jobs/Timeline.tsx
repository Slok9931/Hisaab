import { useState } from "react";
import { EVENTS, inOrder, RESULTS, STAGES } from "../../jobs";
import { dayName, today } from "../../tasks";
import type { Moment } from "../../types";
import { CalendarIcon, NotesIcon, TrashIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { DayPicker } from "../ui/DayPicker";
import { Growing } from "../ui/Growing";
import { StageIcon } from "./parts";

export interface TimelineActions {
  add: (note: { text: string; day: string }) => Promise<boolean>;
  change: (moment: Moment, change: { text?: string; day?: string }) => void;
  remove: (moment: Moment) => void;
}

/** Changes or removes something in the timeline. */
function MomentForm({ moment, actions, onClose }: { moment: Moment; actions: TimelineActions; onClose: () => void }) {
  const [text, setText] = useState(moment.text);
  const [day, setDay] = useState(moment.day);
  const empty = moment.type === "note" && !text.trim();
  const save = () => {
    onClose();
    if (text.trim() !== moment.text || day !== moment.day) actions.change(moment, { text: text.trim(), day });
  };
  // Not a form, as it is inside the one of the editor.
  return (
    <div className="picker moment-form">
      <Growing className="note-input" value={text} maxLength={2000} placeholder={moment.type === "note" ? "What happened?" : "Add a note"} onChange={setText} />
      <DayPicker value={day} onPick={setDay} />
      <div className="editor-actions">
        <button type="button" className="delete" aria-label="Delete from the timeline" onClick={() => { onClose(); actions.remove(moment); }}><TrashIcon /></button>
        <button type="button" className="primary-button" disabled={empty} onClick={save}>Save</button>
      </div>
    </div>
  );
}

function MomentRow({ moment, actions }: { moment: Moment; actions: TimelineActions }) {
  const menu = usePopover();
  const { type, stage, event, result } = moment;
  const title = type === "stage" ? STAGES[stage!].name : type === "event" ? `${event && event !== "other" ? EVENTS[event] : "Event"}: ${RESULTS[result!].toLowerCase()}` : null;
  const icon = type === "stage" ? <StageIcon stage={stage!} />
    : <span className={`category-icon stage-icon ${result === "cleared" ? "c-green" : result === "failed" ? "c-red" : "c-grey"}`}>{type === "event" ? <CalendarIcon /> : <NotesIcon />}</span>;
  return (
    <li>
      <button type="button" {...menu.trigger} aria-label={`Change “${title ?? moment.text}”`}>
        {icon}
        <span className="moment-text">{title && <strong>{title}</strong>}{moment.text && <span>{moment.text}</span>}</span>
        <time dateTime={moment.day}>{dayName(moment.day)}</time>
      </button>
      {menu.anchor && (
        <Popover anchor={menu.anchor} label="Change the timeline" onClose={menu.close}><MomentForm moment={moment} actions={actions} onClose={menu.close} /></Popover>
      )}
    </li>
  );
}

/** What happened so far, newest first. Stages add themselves, and you can write down anything else. */
export function Timeline({ timeline, actions }: { timeline: Moment[]; actions: TimelineActions }) {
  const [text, setText] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const picker = usePopover();
  const add = async () => {
    const note = text.trim();
    if (!note) return;
    setText("");
    if (await actions.add({ text: note, day: day ?? today() })) setDay(null);
    else setText(note);
  };
  return (
    <section className="job-timeline" aria-label="Timeline">
      <h3>Timeline</h3>
      <div className="timeline-add">
        <Growing className="timeline-input" value={text} maxLength={2000} placeholder="What happened?" onChange={(t) => setText(t.replace(/\n/g, " "))}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }} />
        <button type="button" className={day ? "choice set" : "choice"} {...picker.trigger} aria-label={`Day: ${dayName(day ?? today())}`}><CalendarIcon />{dayName(day ?? today())}</button>
        <button type="button" className="pill" disabled={!text.trim()} onClick={() => void add()}>Add</button>
      </div>
      <ol>{inOrder(timeline).reverse().map((m) => <MomentRow key={m.id} moment={m} actions={actions} />)}</ol>
      {picker.anchor && (
        <Popover anchor={picker.anchor} label="Day" onClose={picker.close}>
          <div className="picker"><DayPicker value={day ?? today()} onPick={(d) => { setDay(d); picker.close(); }} /></div>
        </Popover>
      )}
    </section>
  );
}
