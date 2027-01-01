export interface ApiToken {
  created_at: string;
  used_at: string | null;
}
export interface User {
  id: string;
  email: string;
  name: string;
  picture: string | null;
}

export interface Bot {
  username: string;
  name: string;
}

export interface TelegramStatus {
  step: "credentials" | "code" | "password" | "bot" | "ready";
  /** Whether the login code went to the Telegram app, not by SMS or a call. */
  code_in_app: boolean;
  bot_username: string | null;
  bot_name: string | null;
}

export interface BotButton {
  row: number;
  column: number;
  text: string;
  kind: "action" | "link" | "unsupported";
  url: string | null;
}

export interface Entity {
  type: string;
  offset: number;
  length: number;
  url: string | null;
}

export interface Media {
  key: string;
  kind: "photo" | "video" | "gif" | "round" | "voice" | "audio" | "sticker" | "file";
  name: string | null;
  mime: string;
  size: number | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  has_thumb: boolean;
}

export interface LinkPreview {
  url: string;
  site: string | null;
  title: string | null;
  description: string | null;
  has_image: boolean;
}

export interface Reaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface Message {
  id: number;
  outgoing: boolean;
  text: string;
  sent_at: string;
  edited: boolean;
  forwarded: boolean;
  reply_to: number | null;
  entities: Entity[];
  media: Media | null;
  preview: LinkPreview | null;
  extra: { label: string; url: string | null } | null;
  reactions: Reaction[];
  buttons: BotButton[][];
}

export type Repeat = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly";

export interface Step {
  text: string;
  done: boolean;
}

/** Dates are "2026-12-24" and times "17:30", on your own clock. */
export interface Task {
  id: string;
  section_id: string | null;
  title: string;
  notes: string;
  steps: Step[];
  priority: number;
  due_date: string | null;
  due_time: string | null;
  repeat: Repeat;
  /** Of a weekly one. 0 is Monday. */
  repeat_days: number[] | null;
  repeat_until: string | null;
  /** How many times in all from here, with this one. */
  repeat_left: number | null;
  remind_local: string | null;
  /** Shared by all times of one repeating task. */
  series: string | null;
  /** Coming days that don't have a task of their own yet. */
  later: string[];
  created_at: string;
  completed_at: string | null;
}

/** What you can set on a task. */
export type TaskFields = Omit<Task, "id" | "series" | "later" | "created_at" | "completed_at">;
export type TaskChange = Partial<TaskFields> & { done?: boolean };

/** A picture and a colour, by name. */
export interface Look {
  icon: string;
  colour: string;
}

export interface SectionDetails extends Look {
  name: string;
}
export interface TaskSection extends SectionDetails {
  id: string;
}

export interface HabitFields extends Look {
  name: string;
  /** How many times a day. */
  goal: number;
  /** Such as "problems". */
  unit: string;
  /** 0 is Monday. Null for every day, or if it is `per_week`. */
  weekdays: number[] | null;
  /** On any days, but this many a week. */
  per_week: number | null;
  remind_time: string | null;
}
export interface Habit extends HabitFields {
  id: string;
  /** The day it was added. */
  started: string;
  /** How often it was done, by day. */
  marks: Record<string, number>;
}

export interface TaskList {
  sections: TaskSection[];
  tasks: Task[];
}

export type Kind = "expense" | "income";
export type Method = "cash" | "upi" | "card" | "bank";
export type EntryRepeat = "weekly" | "monthly" | "yearly";

/** Money is in hundredths, such as paise. */
export interface EntryFields {
  kind: Kind;
  amount: number;
  category: string;
  note: string;
  method: Method | null;
  day: string;
}

export interface Entry extends EntryFields {
  id: string;
  /** What added it, if it repeats. */
  rule_id: string | null;
  created_at: string;
}

/** Something that is added by itself, next on `day`. */
export interface Rule extends EntryFields {
  id: string;
  repeat: EntryRepeat;
}

export interface CategoryDetails extends Look {
  kind: Kind;
  name: string;
}
export interface Category extends CategoryDetails {
  id: string;
  own: boolean;
}

export interface Habit extends Omit<EntryFields, "day"> {
  count: number;
}

export interface MonthTotal {
  month: string;
  income: number;
  /** By category. */
  spent: Record<string, number>;
}

/** A month of money, with what is needed to understand it. */
export interface Book {
  month: string;
  currency: string;
  categories: Category[];
  /** By category, and "all" for everything together. */
  budgets: Record<string, number>;
  rules: Rule[];
  habits: Habit[];
  entries: Entry[];
  previous: { day: string; category: string; amount: number }[];
  trend: MonthTotal[];
}

/** A week looked back on: the figures, and what the bot wrote about them. */
export interface Review {
  /** Its Sunday. */
  week: string;
  currency: string;
  spent: number;
  spent_before: number;
  categories: (Look & { id: string; name: string; amount: number; before: number })[];
  applied: number;
  applied_before: number;
  /** Applications whose company came back in the week, with the stage they got to. */
  answers: { id: string; company: string; stage: Stage }[];
  /** How each way of applying has worked out so far. */
  portals: { name: string; sent: number; answered: number; rejected: number }[];
  /** `days` are whether it was done, from Sunday. */
  habits: (Look & { id: string; name: string; kept: number; of: number; days: boolean[] })[];
  tasks_done: number;
  tasks_done_before: number;
  /** This and `ahead` are only there for the latest week. */
  tasks_late: number;
  ahead: {
    kind: "task" | "job" | "payment"; id: string; day: string; time: string | null; title: string; detail: string;
    /** On how many days of that week. */
    times: number;
    amount: number | null; income: boolean;
  }[];
  /** In the parts the bot was asked for. What else it wrote is in `text`. */
  note: { headline: string; well: string; slipped: string; next: string[]; text: string } | null;
  noted_at: string | null;
  asked_at: string | null;
  /** Whether the bot is asked every Sunday. */
  automatic: boolean;
}

export type SendMode = "auto" | "file" | "voice";

export interface PendingMessage {
  key: string;
  text: string;
  replyTo: number | null;
  failed: boolean;
  file?: File;
  mode?: SendMode;
  /** Upload progress from 0 to 1. */
  progress?: number;
}

export interface History {
  messages: Message[];
  has_more: boolean;
}

export interface BotInfo {
  commands: { command: string; description: string }[];
  reactions: string[];
}

export interface Updates {
  cursor: number;
  version: number;
  typing: boolean;
  draft: string | null;
  read_up_to: number;
}

/** What you can do to a message, passed down to each bubble. */
export interface MessageActions {
  press: (id: number, row: number, column: number) => Promise<void>;
  react: (message: Message, emoji: string) => void;
  reply: (message: Message) => void;
  edit: (message: Message) => void;
  remove: (message: Message) => void;
  send: (text: string) => void;
  jumpTo: (id: number) => void;
  openPhoto: (id: number) => void;
}

export type Stage = "saved" | "applied" | "test" | "interview" | "offer" | "rejected" | "withdrawn";
export type JobEvent = "test" | "assignment" | "interview" | "talk" | "other";
export type JobReminder = "deadline" | "test" | "interview" | "follow_up" | "other";
export type EventResult = "cleared" | "waiting" | "failed";

export interface Contact {
  name: string;
  /** A phone number, an address or a link. */
  reach: string;
}

/** Something in the timeline of an application. */
export interface Moment {
  id: string;
  type: "stage" | "event" | "note";
  day: string;
  /** When it was written down. */
  at: string;
  text: string;
  stage: Stage | null;
  event: JobEvent | null;
  result: EventResult | null;
}

export interface JobFields {
  company: string;
  role: string;
  website: string;
  job_url: string;
  stage: Stage;
  starred: boolean;
  kind: "full_time" | "internship" | "contract" | null;
  /** How you applied. */
  source: "campus" | "off_campus" | "referral" | null;
  /** Where you applied, such as Internshala. */
  portal: string;
  place: "office" | "hybrid" | "remote" | null;
  location: string;
  /** In your own words, such as "9 LPA". */
  pay: string;
  resume: string;
  contacts: Contact[];
  notes: string;
  applied_on: string | null;
  deadline: string | null;
  event_kind: JobEvent | null;
  event_date: string | null;
  event_time: string | null;
  remind_kind: JobReminder | null;
  /** "2026-12-24T09:00" on your own clock. */
  remind_local: string | null;
}
export interface Job extends JobFields {
  id: string;
  timeline: Moment[];
  created_at: string;
}

export type Importance = "high" | "medium" | "low";
/** News from your bot. */
export interface Story {
  id: string;
  title: string;
  /** What happened. */
  what: string;
  /** Why it matters. */
  why: string;
  source: string;
  url: string;
  topic: string;
  importance: Importance;
  /** When it happened, if the bot said so. */
  day: string | null;
  added_at: string;
  seen_at: string | null;
  saved: boolean;
}

/** A note without its text. */
export interface NoteLine {
  kind: "text" | "heading" | "bullet" | "number" | "todo" | "done" | "quote" | "code" | "row" | "rule";
  text: string;
  /** Lists inside lists. */
  depth: number;
  number: number | null;
}
export interface NoteSummary {
  id: string;
  title: string;
  /** How it starts, without formatting. */
  preview: string;
  /** The same line by line, with what each is. The server makes them, so a new note has none until it is saved. */
  lines: NoteLine[];
  /** Of its checklists: how many are done, of how many. */
  done: number;
  todo: number;
  labels: string[];
  colour: string | null;
  pinned: boolean;
  /** Grows with every change. 0 for one that hasn't been saved yet. */
  version: number;
  created_at: string;
  edited_at: string;
  trashed_at: string | null;
}
/** Formatted text, as the editor makes it. */
export interface NoteDoc {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: NoteDoc[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}
export interface Note extends NoteSummary {
  content: NoteDoc;
}
export interface NoteFields {
  title?: string;
  content?: NoteDoc;
  labels?: string[];
  colour?: string | null;
  pinned?: boolean;
  trashed?: boolean;
}

export type ExerciseKind = "reps" | "time";
/** Not done yet without `reps` or `seconds`. Without `weight`, it is with your own. */
export interface WorkoutSet {
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  km: number | null;
}
export interface Exercise {
  name: string;
  kind: ExerciseKind;
  sets: WorkoutSet[];
}
export interface Workout {
  id: string;
  day: string;
  name: string;
  note: string;
  exercises: Exercise[];
}
/** Exercises that are done together, with how many sets of each. */
export interface Routine {
  id: string;
  name: string;
  exercises: { name: string; kind: ExerciseKind; sets: number }[];
}
export type Meal = "breakfast" | "lunch" | "snack" | "dinner";
export interface Macros {
  kcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}
/** Something eaten. The numbers are for all of it, not for one. */
export interface Food extends Macros {
  id: string;
  day: string;
  meal: Meal;
  name: string;
  quantity: number;
  unit: string;
}
/** For a day. */
export interface FitnessGoals {
  kcal: number | null;
  protein: number | null;
}
/** Newest first. */
export interface Fitness {
  workouts: Workout[];
  routines: Routine[];
  food: Food[];
  /** In kilograms, by day. */
  weights: Record<string, number>;
  goals: FitnessGoals;
}
