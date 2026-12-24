import { addDays, dayName, minutesBefore, reminderAt, reminderChoices, timeName, toDate, toDay, today } from "./tasks";
import type { Job, JobEvent, JobFields, JobReminder, Moment, Stage } from "./types";

/** Each stage with its name and its colour, in order. */
export const STAGES: Record<Stage, { name: string; colour: string }> = {
  saved: { name: "Saved", colour: "slate" },
  applied: { name: "Applied", colour: "blue" },
  test: { name: "Assessment", colour: "violet" },
  interview: { name: "Interview", colour: "orange" },
  offer: { name: "Offer", colour: "green" },
  rejected: { name: "Rejected", colour: "red" },
  withdrawn: { name: "Withdrawn", colour: "grey" },
};
export const ALL_STAGES = Object.keys(STAGES) as Stage[];
export const OPEN_STAGES: Stage[] = ["saved", "applied", "test", "interview", "offer"];
export const CLOSED_STAGES: Stage[] = ["rejected", "withdrawn"];
export const isClosed = (job: Pick<Job, "stage">) => CLOSED_STAGES.includes(job.stage);
/** The stage after this one, if there is one. */
export const nextStage = (stage: Stage): Stage | undefined => OPEN_STAGES[OPEN_STAGES.indexOf(stage) + 1 || 99];

export const EVENTS: Record<JobEvent, string> = {
  test: "Online test", assignment: "Assignment", interview: "Interview", talk: "Company talk", other: "Other event",
};
export const eventName = (job: Pick<JobFields, "event_kind">) =>
  !job.event_kind || job.event_kind === "other" ? "Event" : EVENTS[job.event_kind];
export const REMINDERS: Record<JobReminder, string> = {
  deadline: "Last day to apply", test: "Online test", interview: "Interview", follow_up: "Follow up", other: "Something else",
};
export const KINDS = { full_time: "Full-time", internship: "Internship", contract: "Contract" };
export const SOURCES = { campus: "On campus", off_campus: "Off campus", referral: "Referral" };
export const PLACES = { office: "In office", hybrid: "Hybrid", remote: "Remote" };
export const RESULTS = { cleared: "Cleared", waiting: "Waiting for the result", failed: "Not cleared" };

export const blankJob = (preset: Partial<JobFields>): JobFields => ({
  company: "", role: "", website: "", job_url: "", stage: "saved", starred: false, kind: null, source: null, portal: "", place: null,
  location: "", pay: "", resume: "", contacts: [], notes: "", applied_on: null, deadline: null, event_kind: null,
  event_date: null, event_time: null, remind_kind: null, remind_local: null, ...preset,
});

const COLOURS = ["blue", "orange", "aqua", "magenta", "green", "violet", "red", "brown", "olive", "plum"];
/** The same company always has the same colour. */
export function companyColour(company: string) {
  let hash = 0;
  for (const letter of company.trim().toLowerCase()) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  return COLOURS[hash % COLOURS.length];
}

const clock = () => {
  const now = new Date();
  return `${toDay(now)}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
};

/** Its day and time have come, and nobody said how it went. */
export function eventIsOver({ event_date, event_time }: Pick<JobFields, "event_date" | "event_time">) {
  return !!event_date && `${event_date}T${event_time ?? "23:59"}` < clock();
}
export const deadlineMatters = (job: Pick<JobFields, "deadline" | "stage">) => !!job.deadline && job.stage === "saved";
/** Not once it has ended, and not to apply once you have. */
export const willRemind = (job: Pick<JobFields, "remind_local" | "remind_kind" | "stage">) =>
  !!job.remind_local && job.remind_local >= clock() && !CLOSED_STAGES.includes(job.stage)
  && (job.remind_kind !== "deadline" || job.stage === "saved");

/** Oldest first. What was written down later on the same day comes later. */
export const inOrder = (timeline: Moment[]) =>
  [...timeline].sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));

const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
const QUIET_DAYS = 14;
/** For how many days you have heard nothing, once that is long and nothing is planned. */
export function quietDays(job: Job) {
  if (!["applied", "test", "interview"].includes(job.stage) || job.event_date || willRemind(job)) return null;
  const last = job.timeline.reduce((day, m) => (m.day > day ? m.day : day), job.applied_on ?? "");
  const days = last ? daysBetween(last, today()) : 0;
  return days >= QUIET_DAYS ? days : null;
}

export interface Coming {
  type: "event" | "deadline" | "reminder";
  day: string;
  time: string | null;
  text: string;
}
/** Everything with a date that is still ahead, or that waits for you. */
export function coming(job: Job): Coming[] {
  if (isClosed(job)) return [];
  const all: Coming[] = [];
  if (job.event_date) all.push({ type: "event", day: job.event_date, time: job.event_time, text: eventName(job) });
  if (deadlineMatters(job)) all.push({ type: "deadline", day: job.deadline!, time: null, text: "Last day" });
  if (willRemind(job)) {
    const [day, time] = job.remind_local!.split("T");
    all.push({ type: "reminder", day, time, text: `Reminder: ${REMINDERS[job.remind_kind ?? "other"].toLowerCase()}` });
  }
  return all.sort(byMoment);
}
export const byMoment = (a: Pick<Coming, "day" | "time">, b: Pick<Coming, "day" | "time">) =>
  a.day.localeCompare(b.day) || (a.time ?? "99").localeCompare(b.time ?? "99");
/** The date that matters most: an event or the last day to apply. */
export const nextDate = (job: Job) => coming(job).find((c) => c.type !== "reminder");
export const whenName = (day: string, time: string | null) => dayName(day) + (time ? `, ${timeName(time)}` : "");

/** What needs you first, then the newest. */
export function byNext(a: Job, b: Job) {
  const [first, second] = [nextDate(a), nextDate(b)];
  if (first && second) return byMoment(first, second);
  if (first || second) return first ? -1 : 1;
  return Number(b.starred) - Number(a.starred) || b.created_at.localeCompare(a.created_at);
}

/** Roughly what it pays in a year, only to put jobs in order. */
export function yearlyPay(pay: string) {
  const text = pay.toLowerCase().replace(/,/g, "");
  const numbers = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(k|l(?=pa|akh|\b)|cr)?/g)];
  if (!numbers.length) return 0;
  const units: Record<string, number> = { k: 1e3, l: 1e5, cr: 1e7 };
  const unit = numbers.findLast((n) => n[2])?.[2];
  const value = Math.max(...numbers.map((n) => Number(n[1]) * (units[n[2] ?? unit ?? ""] ?? 1)));
  return /month|\bpm\b|\/\s*m/.test(text) ? value * 12 : value;
}

/** A web address that can be opened, or null. */
export function asLink(text: string) {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && /[^.]\.[^.]/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

// Reminders are kept as a moment. If that is some time before the event or the last day, they move along with it.

const anchor = (job: JobFields, kind: JobReminder | null) =>
  kind === "deadline" ? { due_date: job.deadline, due_time: null }
    : kind === "follow_up" ? { due_date: null, due_time: null }
      : { due_date: job.event_date, due_time: job.event_time };
const reminderOfEvent = (job: JobFields): JobReminder =>
  job.event_kind === "test" || job.event_kind === "interview" ? job.event_kind : "other";

export interface ReminderChoice {
  label: string;
  kind: JobReminder;
  at: string;
}
export function reminderIdeas(job: JobFields): ReminderChoice[] {
  const now = clock();
  const before = (day: string, time: string | null, kind: JobReminder, name: string) =>
    reminderChoices(time).filter(([m]) => m === 0 ? !time : m >= 30)
      .map(([m, label]) => ({ kind, label: `${name}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`, at: reminderAt(day, time, m) }));
  return [
    ...(job.event_date ? before(job.event_date, job.event_time, reminderOfEvent(job), eventName(job)) : []),
    ...(deadlineMatters(job) ? before(job.deadline!, null, "deadline", "Last day") : []),
    ...(job.stage === "saved" ? [] : ([[3, "3 days"], [7, "a week"]] as const)
      .map(([days, name]) => ({ kind: "follow_up" as const, label: `Follow up in ${name}`, at: `${addDays(today(), days)}T10:00` }))),
  ].filter((idea) => idea.at > now);
}

/** The same change, with the reminder moved along if it was tied to a date that changes. */
export function withReminder(job: JobFields, change: Partial<JobFields>): Partial<JobFields> {
  const next = { ...job, ...change };
  if (!next.event_date) next.event_time = null;
  const result = { ...change, event_time: next.event_time };
  if (!job.remind_local) return result;
  const was = anchor(job, job.remind_kind);
  const is = anchor(next, job.remind_kind);
  if (was.due_date === is.due_date && was.due_time === is.due_time) return result;
  const minutes = minutesBefore({ ...was, remind_local: job.remind_local });
  if (minutes === null) return result;
  if (!is.due_date) return { ...result, remind_local: null, remind_kind: null };
  const fits = reminderChoices(is.due_time).some(([m]) => m === minutes);
  return { ...result, remind_local: reminderAt(is.due_date, is.due_time, fits ? minutes : is.due_time ? 60 : 0) };
}

// Numbers

/** Where you applied: the portal, or else the way. */
export const channelOf = (job: Pick<JobFields, "portal" | "source">) => job.portal || (job.source && SOURCES[job.source]) || "";
/** Each of them with its applications, the most used first. */
export function byChannel(jobs: Job[]) {
  const channels = new Map<string, Job[]>();
  for (const job of jobs) channels.set(channelOf(job), [...(channels.get(channelOf(job)) ?? []), job]);
  return [...channels].map(([name, list]) => ({ name, list })).sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
}

/** How far it got, also if it has ended since. 0 is saved, 4 is an offer. */
export function reached(job: Job) {
  const stages = [job.stage, ...job.timeline.map((m) => m.stage)];
  const tested = job.timeline.map((m) => (m.type !== "event" ? null : m.event === "assignment" ? "test" : m.event === "test" || m.event === "interview" ? m.event : null));
  return Math.max(job.applied_on ? 1 : 0, ...[...stages, ...tested].map((s) => (s ? OPEN_STAGES.indexOf(s) : 0)));
}

/** Monday of the week it is in. */
export const weekOf = (day: string) => addDays(day, -((toDate(day).getDay() + 6) % 7));

// Guessing, so that adding one takes one line

const ROLE_WORDS = new Set(("sde swe software developer dev engineer engineering intern internship analyst data frontend front-end backend back-end "
  + "fullstack full-stack full web mobile android ios ml ai machine devops cloud qa tester test associate trainee graduate product business "
  + "consultant designer ui ux research scientist manager programmer system systems security cyber network java python react node").split(" "));
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY = "(today|tomorrow|yesterday|\\d{1,2}(?:st|nd|rd|th)? (?:of )?[a-z]{3,9}|[a-z]{3,9} \\d{1,2}|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)";

/** Reads "5 jan", "tomorrow" or "friday": the next one, or with `back` the last one. */
function readDay(text: string, back: boolean) {
  const words = text.toLowerCase().replace(" of ", " ").split(" ");
  const now = today();
  const relative = { today: 0, tomorrow: 1, yesterday: -1 }[words[0]];
  if (relative !== undefined) return addDays(now, relative);
  const weekday = words.length === 1 ? WEEKDAYS.findIndex((w) => words[0].startsWith(w)) : -1;
  if (weekday >= 0) {
    const ahead = (weekday - ((toDate(now).getDay() + 6) % 7) + 7) % 7;
    return addDays(now, back ? (ahead ? ahead - 7 : 0) : ahead);
  }
  const month = MONTHS.findIndex((m) => words.some((w) => w.startsWith(m)));
  const number = Number(words.map((w) => w.match(/^\d+/)?.[0]).find(Boolean));
  if (month < 0 || !number) return null;
  const year = Number(now.slice(0, 4));
  const at = (y: number) => new Date(y, month, number);
  if (at(year).getMonth() !== month) return null; // 31 June
  const day = toDay(at(year));
  // Close to the new year, "5 jan" is in the next one, and "20 dec" was in the last.
  if (!back && daysBetween(now, day) < -30) return toDay(at(year + 1));
  if (back && day > now) return toDay(at(year - 1));
  return day;
}

/** Understands "Infosys SDE 9 LPA apply by 5 Jan". Null without a company. */
export function readLine(line: string): JobFields | null {
  let text = ` ${line.trim().replace(/\s+/g, " ")} `;
  const found: Partial<JobFields> = {};
  const take = (pattern: RegExp) => {
    const match = text.match(pattern);
    if (match) text = text.replace(match[0], " ");
    return match;
  };
  const link = take(/ (?:https?:\/\/|www\.)\S+(?= )/i);
  const url = link && asLink(link[0]);
  if (url) found.job_url = url;

  const day = (pattern: string, back: boolean) => {
    const match = text.match(new RegExp(` (?:${pattern}) ${DAY}(?= )`, "i"));
    const read = match && readDay(match[1], back);
    if (read) text = text.replace(match[0], " ");
    return read;
  };
  const deadline = day("(?:apply )?(?:by|before|till|until)|deadline|last date", false);
  if (deadline) found.deadline = deadline;
  const applied = day("applied(?: on)?", true) ?? (take(/ applied(?= )/i) ? today() : null);
  if (applied) Object.assign(found, { stage: "applied", applied_on: applied });

  const pay = take(/ (?:₹|rs\.? ?)?\d[\d.,]*(?: ?(?:-|–|to) ?\d[\d.,]*)? ?(?:lpa|lakhs?|crores?|cr|k)(?: ?(?:\/|per |a |p)\s?(?:month|m|year|annum|a))?(?= )/i)
    ?? take(/ ₹ ?\d[\d.,]*(?: ?(?:\/|per |a |p)\s?(?:month|m|year|annum|a))?(?= )/i);
  if (pay) found.pay = pay[0].trim().replace(/lpa/i, "LPA");
  const place = take(/ (remote|hybrid)(?= )/i);
  if (place) found.place = place[1].toLowerCase() as JobFields["place"];
  const source = take(/ (?:via |through |by |on |from )?(off[- ]campus|on[- ]campus|campus|referral|referred)(?= )/i);
  if (source) found.source = /off/i.test(source[1]) ? "off_campus" : /campus/i.test(source[1]) ? "campus" : "referral";
  if (/ intern(ship)?(?= )/i.test(text)) found.kind = "internship";

  const rest = text.replace(/ (?:for|as)(?= *$)/i, "").replace(/[,;|–-]+(?= )/g, " ").replace(/\s+/g, " ").trim();
  const at = rest.match(/^(.+?) (?:at|@) (.+)$/i);
  const words = rest.split(" ");
  const start = words.findIndex((w, i) => i > 0 && ROLE_WORDS.has(w.toLowerCase()));
  let [company, role] = at ? [at[2], at[1]] : start > 0 ? [words.slice(0, start).join(" "), words.slice(start).join(" ")] : [rest, ""];
  company = company.replace(/ (?:for|as)$/i, "");
  // Only a link was given: its site often is the company's.
  if (!company && url) company = new URL(url).hostname.split(".").slice(-2)[0];
  if (!company) return null;
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return blankJob({ ...found, company: capital(company).slice(0, 120), role: capital(role).slice(0, 160) });
}
