import { useEffect, useRef, useState, type ReactNode } from "react";
import { isTouch } from "../../device";
import { useNotifications } from "../../hooks/useNotifications";
import {
  ALL_STAGES, asLink, blankJob, eventIsOver, EVENTS, isClosed, KINDS, PLACES, reminderIdeas, REMINDERS, SOURCES, STAGES, withReminder,
} from "../../jobs";
import { dayName, nextHour, reminderName, timeName, today } from "../../tasks";
import type { Contact, EventResult, Job, JobEvent, JobFields, JobReminder } from "../../types";
import {
  BackIcon, BellIcon, BellOffIcon, BriefcaseIcon, CalendarIcon, CheckIcon, ClockIcon, CloseIcon, CoinsIcon, CompanyIcon, EditIcon, EndIcon, InterviewIcon,
  LinkIcon, LinkOutIcon, NotesIcon, PeopleIcon, PersonIcon, PlaceIcon, PlusIcon, PortalIcon, ResumeIcon, StarIcon, SwapIcon, TagIcon, TalkIcon, TestIcon,
  TrashIcon, WebsiteIcon, AppliedIcon,
} from "../Icons";
import { Property, TimePicker } from "../tasks/pickers";
import { DayPicker } from "../ui/DayPicker";
import { Growing } from "../ui/Growing";
import { Options } from "../ui/Options";
import { TimeWheels } from "../ui/TimeWheels";
import { HowDidItGo, StageIcon } from "./parts";
import { Timeline, type TimelineActions } from "./Timeline";

const FIELDS = Object.keys(blankJob({})) as (keyof JobFields)[];
const SAVE_MS = 700;
const EVENT_ICONS: Record<JobEvent, ReactNode> = { test: <TestIcon />, assignment: <EditIcon />, interview: <InterviewIcon />, talk: <TalkIcon />, other: <CalendarIcon /> };
const REMINDER_ICONS: Record<JobReminder, ReactNode> = {
  deadline: <EndIcon />, test: <TestIcon />, interview: <InterviewIcon />, follow_up: <AppliedIcon />, other: <BellIcon />,
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const options = <T extends string>(names: Record<T, string>, icons?: Record<T, ReactNode>) =>
  (Object.keys(names) as T[]).map((value) => ({ value, label: names[value], icon: icons?.[value] }));

/** A line to type in. */
function TextLine({ icon, label, value, placeholder, maxLength, onChange, link = false }: {
  icon: ReactNode;
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  onChange: (value: string) => void;
  /** Whether it should be a web address, which can then be opened. */
  link?: boolean;
}) {
  const address = link ? asLink(value) : null;
  const wrong = link && !!value.trim() && !address;
  return (
    <label className={value ? "property text-line set" : "property text-line"}>
      <span className="property-icon">{icon}</span>
      <span>{label}</span>
      <input value={value} maxLength={maxLength} placeholder={placeholder} aria-invalid={wrong || undefined} inputMode={link ? "url" : undefined}
        autoCapitalize={link ? "off" : undefined} autoComplete="off" spellCheck={!link} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
      {address && <a className="property-clear" href={address} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${label.toLowerCase()}`}><LinkOutIcon /></a>}
      {wrong && <small className="wrong">Not a web address yet, so it isn't saved</small>}
    </label>
  );
}

function ReminderPicker({ form, onPick }: { form: JobFields; onPick: (reminder: Pick<JobFields, "remind_local" | "remind_kind">) => void }) {
  const ideas = reminderIdeas(form);
  const set = form.remind_local;
  const custom = !!set && !ideas.some((i) => i.at === set);
  const [choosing, setChoosing] = useState(custom || !ideas.length);
  const [moment, setMoment] = useState(set ?? nextHour());
  if (choosing) {
    const [day, time] = moment.split("T");
    return (
      <>
        {ideas.length > 0 && <button type="button" className="picker-back" onClick={() => setChoosing(false)}><BackIcon /> Other choices</button>}
        <DayPicker value={day} min={today()} onPick={(d) => setMoment(`${d}T${time}`)} />
        <TimeWheels value={time} onChange={(t) => setMoment(`${day}T${t}`)} />
        <button type="button" className="primary-button" onClick={() => onPick({ remind_local: moment, remind_kind: form.remind_kind ?? "other" })}>Set reminder</button>
      </>
    );
  }
  return (
    <Options<string> label="Reminder" value={custom ? "custom" : set ?? "none"}
      onPick={(choice) => {
        const idea = ideas.find((i) => i.at === choice);
        if (choice === "custom") setChoosing(true);
        else onPick({ remind_local: idea?.at ?? null, remind_kind: idea?.kind ?? null });
      }}
      options={[
        { value: "none", label: "No reminder", icon: <BellOffIcon /> },
        ...ideas.map((i) => ({ value: i.at, label: i.label, icon: REMINDER_ICONS[i.kind] })),
        { value: "custom", label: "Choose a time", icon: <ClockIcon /> },
      ]} />
  );
}

function Contacts({ contacts, onChange }: { contacts: Contact[]; onChange: (contacts: Contact[]) => void }) {
  const set = (index: number, change: Partial<Contact>) => onChange(contacts.map((c, i) => (i === index ? { ...c, ...change } : c)));
  return (
    <div className="property-card contacts">
      {contacts.map((contact, i) => (
        <div key={i} className="property contact">
          <span className="property-icon"><PersonIcon /></span>
          <div>
            <input value={contact.name} maxLength={120} placeholder="Name" aria-label="Name" autoComplete="off" onChange={(e) => set(i, { name: e.target.value })} />
            <input value={contact.reach} maxLength={200} placeholder="Phone, email or link" aria-label="Phone, email or link" autoComplete="off" autoCapitalize="off"
              onChange={(e) => set(i, { reach: e.target.value })} />
          </div>
          <button type="button" className="property-clear" aria-label={`Remove ${contact.name || "this person"}`} onClick={() => onChange(contacts.filter((_, n) => n !== i))}><CloseIcon /></button>
        </div>
      ))}
      {contacts.length < 20 && (
        <button type="button" className="property property-open" onClick={() => onChange([...contacts, { name: "", reach: "" }])}>
          <span className="property-icon">{contacts.length ? <PlusIcon /> : <PeopleIcon />}</span><span>{contacts.length ? "Add another person" : "Add a person, such as HR or who referred you"}</span>
        </button>
      )}
    </div>
  );
}

/** Everything about an application. Changes to an existing one save themselves. */
export function JobEditor({ job, start, onSave, onRemove, onFinishEvent, onClose, onProblem, timeline }: {
  /** Null while adding a new one. */
  job: Job | null;
  start: JobFields;
  onSave: (fields: Partial<JobFields>) => void;
  /** Returns whether it was removed. */
  onRemove?: () => Promise<boolean>;
  onFinishEvent?: (result: EventResult) => void;
  onClose: () => void;
  onProblem: (message: string) => void;
  timeline?: TimelineActions;
}) {
  const [form, setForm] = useState(start);
  const notifications = useNotifications();
  const set = (change: Partial<JobFields>) => setForm((now) => ({ ...now, ...withReminder(now, change) }));

  const saved = useRef(start);
  const discarded = useRef(false);
  /** What it is once saved: trimmed, and with links that can be opened. */
  const ready = (now: JobFields): JobFields => ({
    ...now,
    company: now.company.trim() || saved.current.company, role: now.role.trim(), location: now.location.trim(), pay: now.pay.trim(), resume: now.resume.trim(), portal: now.portal.trim(),
    website: now.website.trim() && (asLink(now.website) ?? saved.current.website),
    job_url: now.job_url.trim() && (asLink(now.job_url) ?? saved.current.job_url),
    contacts: now.contacts.map((c) => ({ name: c.name.trim(), reach: c.reach.trim() })).filter((c) => c.name || c.reach),
  });
  const flush = () => {
    if (discarded.current) return;
    const next = ready(form);
    const changed = Object.fromEntries(FIELDS.filter((key) => !same(next[key], saved.current[key])).map((key) => [key, next[key]])) as Partial<JobFields>;
    if (!Object.keys(changed).length) return;
    saved.current = next;
    onSave(changed);
  };
  const latest = useRef(flush);
  latest.current = flush;
  const existing = !!job;
  // Soon after a change, and at once when you leave.
  useEffect(() => {
    if (!existing) return;
    const timer = setTimeout(() => latest.current(), SAVE_MS);
    return () => clearTimeout(timer);
  }, [existing, form]);
  useEffect(() => {
    if (!existing) return;
    const hidden = () => { if (document.hidden) latest.current(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      latest.current();
    };
  }, [existing]);
  // Takes over what changed elsewhere, such as by moving it on the board.
  useEffect(() => {
    if (!job) return;
    const changed = Object.fromEntries(FIELDS.filter((key) => !same(job[key], saved.current[key])).map((key) => [key, job[key]])) as Partial<JobFields>;
    if (!Object.keys(changed).length) return;
    saved.current = { ...saved.current, ...changed };
    setForm((now) => ({ ...now, ...changed }));
  }, [job]);

  const create = () => {
    if (!form.company.trim()) return;
    onSave(ready(form));
    onClose();
  };
  const turnOn = async () => {
    const problem = await notifications.toggle();
    if (problem) onProblem(problem);
  };
  const pick = (value: string | null, onPick: (day: string) => void, close: () => void) =>
    <DayPicker value={value} onPick={(day) => { onPick(day); close(); }} />;

  return (
    <form className="editor job-editor" onSubmit={(e) => { e.preventDefault(); if (existing) onClose(); else create(); }}>
      <div className="editor-title">
        <Growing className="title-input" value={form.company} maxLength={120} placeholder="Company" autoFocus={!job || !isTouch()} data-focus={job ? undefined : true}
          onChange={(company) => set({ company: company.replace(/\n/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); (e.currentTarget as HTMLElement).closest("form")!.querySelector<HTMLElement>(".role-input")!.focus(); } }} />
        <button type="button" className={form.starred ? "icon-button star on" : "icon-button star"} aria-pressed={form.starred} aria-label="Star"
          title="Star" onClick={() => set({ starred: !form.starred })}><StarIcon /></button>
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>
      <Growing className="role-input" value={form.role} maxLength={160} placeholder="Role, such as Software Engineer" onChange={(role) => set({ role: role.replace(/\n/g, " ") })}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (job) (e.currentTarget as HTMLElement).blur(); else create(); } }} />

      <div className="stage-steps" role="radiogroup" aria-label="Stage">
        {ALL_STAGES.map((stage) => (
          <button key={stage} type="button" role="radio" aria-checked={form.stage === stage} className={`c-${STAGES[stage].colour}`}
            onClick={() => set({ stage, ...(stage === "applied" && !form.applied_on && { applied_on: today() }) })}><StageIcon stage={stage} />{STAGES[stage].name}</button>
        ))}
      </div>

      {job && onFinishEvent && !isClosed(form) && eventIsOver(form) && (
        <div className="ask-event"><strong>How did it go?</strong>
          <HowDidItGo onAnswer={(result) => { latest.current(); onFinishEvent(result); }} /></div>
      )}

      <h3>Dates</h3>
      <div className="property-card">
        <Property icon={<AppliedIcon />} label="Applied on" value={form.applied_on && dayName(form.applied_on)} onClear={() => set({ applied_on: null })}>
          {(close) => pick(form.applied_on, (applied_on) => set({ applied_on, ...(form.stage === "saved" && applied_on <= today() && { stage: "applied" }) }), close)}
        </Property>
        <Property icon={<EndIcon />} label="Last day to apply" value={form.deadline && dayName(form.deadline)} onClear={() => set({ deadline: null })}>
          {(close) => pick(form.deadline, (deadline) => set({ deadline }), close)}
        </Property>
        <Property icon={form.event_kind ? EVENT_ICONS[form.event_kind] : <CalendarIcon />} label="Event" value={form.event_kind && EVENTS[form.event_kind]} onClear={() => set({ event_kind: null })}>
          {(close) => <Options<JobEvent | null> label="Event" value={form.event_kind} options={options(EVENTS, EVENT_ICONS)} onPick={(event_kind) => { set({ event_kind }); close(); }} />}
        </Property>
        <Property icon={<CalendarIcon />} label="Event date" value={form.event_date && dayName(form.event_date)} onClear={() => set({ event_date: null })}>
          {(close) => pick(form.event_date, (event_date) => set({
            event_date, event_kind: form.event_kind ?? (form.stage === "test" || form.stage === "interview" ? form.stage : null),
          }), close)}
        </Property>
        {form.event_date && (
          <Property icon={<ClockIcon />} label="Event time" value={form.event_time && timeName(form.event_time)} onClear={() => set({ event_time: null })}>
            {(close) => <TimePicker value={form.event_time} onPick={(event_time) => { set({ event_time }); close(); }} />}
          </Property>
        )}
      </div>
      <div className="property-card">
        <Property icon={<BellIcon />} label="Next reminder" tone="amber" value={form.remind_local && reminderName(form.remind_local)}
          onClear={() => set({ remind_local: null, remind_kind: null })}>
          {(close) => <ReminderPicker form={form} onPick={(reminder) => { set(reminder); close(); }} />}
        </Property>
        {form.remind_local && (
          <Property icon={REMINDER_ICONS[form.remind_kind ?? "other"]} label="Reminder type" tone="amber" value={REMINDERS[form.remind_kind ?? "other"]}>
            {(close) => <Options label="Reminder type" value={form.remind_kind ?? "other"} options={options(REMINDERS, REMINDER_ICONS)} onPick={(remind_kind) => { set({ remind_kind }); close(); }} />}
          </Property>
        )}
        {form.remind_local && !notifications.on && (
          <p className="editor-hint">
            Notifications are off on this device, so reminders won't show here.
            {notifications.supported && <button type="button" disabled={notifications.busy} onClick={() => void turnOn()}>Turn on</button>}
          </p>
        )}
      </div>

      <h3>The job</h3>
      <div className="property-card">
        <TextLine icon={<LinkIcon />} label="Job link" value={form.job_url} maxLength={2000} placeholder="Paste it here" link onChange={(job_url) => set({ job_url })} />
        <TextLine icon={<WebsiteIcon />} label="Website" value={form.website} maxLength={2000} placeholder="company.com" link onChange={(website) => set({ website })} />
        <TextLine icon={<CoinsIcon />} label="Pay" value={form.pay} maxLength={80} placeholder="9 LPA" onChange={(pay) => set({ pay })} />
        <TextLine icon={<PlaceIcon />} label="Location" value={form.location} maxLength={120} placeholder="Bengaluru" onChange={(location) => set({ location })} />
        <Property icon={<CompanyIcon />} label="Workplace" value={form.place && PLACES[form.place]} onClear={() => set({ place: null })}>
          {(close) => <Options<JobFields["place"]> label="Workplace" value={form.place} options={options(PLACES)} onPick={(place) => { set({ place }); close(); }} />}
        </Property>
        <Property icon={<BriefcaseIcon />} label="Type" value={form.kind && KINDS[form.kind]} onClear={() => set({ kind: null })}>
          {(close) => <Options<JobFields["kind"]> label="Type" value={form.kind} options={options(KINDS)} onPick={(kind) => { set({ kind }); close(); }} />}
        </Property>
        <Property icon={form.source ? <SwapIcon /> : <TagIcon />} label="Applied through" value={form.source && SOURCES[form.source]} onClear={() => set({ source: null })}>
          {(close) => <Options<JobFields["source"]> label="Applied through" value={form.source} options={options(SOURCES)} onPick={(source) => { set({ source }); close(); }} />}
        </Property>
        <TextLine icon={<PortalIcon />} label="Portal" value={form.portal} maxLength={80} placeholder="Internshala, LinkedIn…" onChange={(portal) => set({ portal })} />
        <TextLine icon={<ResumeIcon />} label="Résumé" value={form.resume} maxLength={120} placeholder="Which version" onChange={(resume) => set({ resume })} />
      </div>
      <Contacts contacts={form.contacts} onChange={(contacts) => set({ contacts })} />

      <h3>Notes</h3>
      <div className="property-card job-notes">
        <NotesIcon />
        <Growing className="notes-input" value={form.notes} maxLength={10000} placeholder="Rounds, questions, bond, things to prepare…" onChange={(notes) => set({ notes })} />
      </div>
      {job && timeline && <Timeline timeline={job.timeline} actions={timeline} />}

      <div className="editor-actions">
        {onRemove && (
          <button type="button" className="delete" aria-label="Delete application" title="Delete application"
            onClick={async () => {
              discarded.current = true; // Leaving it closes the editor, which would save.
              if (!(await onRemove())) discarded.current = false;
            }}><TrashIcon /></button>
        )}
        <button type="submit" className="primary-button" disabled={!job && !form.company.trim()}>
          {job ? <CheckIcon /> : <PlusIcon />}{job ? "Done" : "Add application"}
        </button>
      </div>
    </form>
  );
}
