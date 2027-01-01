import { during } from "./activity";
import type {
  ApiToken, Book, Bot, BotInfo, Category, CategoryDetails, Entry, EntryFields, EntryRepeat, EventResult, Fitness, FitnessGoals, Food, Habit, HabitFields, History, Job, JobFields, Message, Note, NoteFields, NoteSummary, PendingMessage, Review, Routine, Rule, SectionDetails, SendMode, Story, Task, TaskChange, TaskList, TaskSection, TelegramStatus, Updates, User, Workout,
} from "./types";

export const MAX_FILE_MB = 50;
export const MAX_CAPTION = 1024;
/** Browsers allow 64 kB in all, and one letter can take 3 bytes. */
const MAX_KEEPALIVE = 20_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The detail is a sentence, or a list when a form field was not accepted. */
function toError(status: number, body: { detail?: unknown } | null) {
  const detail = Array.isArray(body?.detail) ? body.detail[0]?.msg : body?.detail;
  const message = typeof detail === "string" ? detail.replace(/^Value error, /, "") : null;
  return new ApiError(status, message ?? "Something went wrong");
}

/** True when the page can't continue: signed out (401), or Telegram isn't connected (409). */
export const isAccessLost = (cause: unknown): cause is ApiError =>
  cause instanceof ApiError && (cause.status === 401 || cause.status === 409);

export const errorMessage = (cause: unknown) =>
  cause instanceof ApiError ? cause.message : "You appear to be offline";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Requested-With": "hisaab" },
  });
  if (!response.ok) throw toError(response.status, await response.json().catch(() => null));
  return response.status === 204 ? (undefined as T) : response.json();
}

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** These show in their own place that they are on their way, or nobody waits for them. */
const QUIET = /^\/(auth|push|telegram|notes|news\/seen|chat\/(read|search|messages$|messages\/\d+\/reaction))|\/search$/;

const send = <T>(method: string, path: string, body?: unknown) => {
  const work = request<T>(path, { method, body: body ? JSON.stringify(body) : undefined });
  if (QUIET.test(path)) return work;
  return during(path.endsWith("/press") ? "Waiting for the bot" : method === "DELETE" ? "Deleting" : "Saving", work);
};

/** Uses XMLHttpRequest because fetch cannot report upload progress. */
function upload(
  item: PendingMessage & { file: File; mode?: SendMode },
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Message> {
  const form = new FormData();
  form.set("mode", item.mode ?? "auto");
  form.set("caption", item.text);
  if (item.replyTo) form.set("reply_to", String(item.replyTo));
  form.set("file", item.file);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/chat/files");
    xhr.setRequestHeader("X-Requested-With", "hisaab");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status === 201 ? resolve(xhr.response) : reject(toError(xhr.status, xhr.response));
    xhr.onerror = () => reject(new Error("offline"));
    xhr.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}

export const api = {
  me: () => request<User>("/auth/me"),
  logout: (device?: string) => send<void>("POST", "/auth/logout", { device }),
  /** Photos and files the browser has kept. Can take seconds, so nobody waits for it, and it goes on after you leave. */
  clearCache: () => void request<void>("/auth/clear-cache", { method: "POST", keepalive: true }).catch(() => undefined),
  /** Everything about you, for good. */
  deleteAccount: () => send<{ session_ended: boolean }>("DELETE", "/auth/account"),
  token: {
    get: () => request<ApiToken | null>("/token"),
    create: () => send<ApiToken & { token: string }>("POST", "/token"),
    revoke: () => send<void>("DELETE", "/token"),
  },
  telegram: {
    status: () => request<TelegramStatus>("/telegram/status"),
    start: (details: { api_id: number; api_hash: string; phone: string }) =>
      send<TelegramStatus>("POST", "/telegram/start", details),
    code: (code: string) => send<TelegramStatus>("POST", "/telegram/code", { code }),
    password: (password: string) => send<TelegramStatus>("POST", "/telegram/password", { password }),
    bot: () => send<TelegramStatus>("POST", "/telegram/bot"),
    cancel: () => send<void>("POST", "/telegram/cancel"),
    disconnect: () => send<{ session_ended: boolean }>("DELETE", "/telegram"),
  },
  push: {
    key: () => request<{ key: string }>("/push/key"),
    add: (subscription: PushSubscriptionJSON) => send<void>("POST", "/push/devices", subscription),
    remove: (endpoint: string) => send<void>("DELETE", "/push/devices", { endpoint }),
    test: () => send<void>("POST", "/push/test"),
  },
  tasks: {
    all: () => request<TaskList>("/tasks"),
    add: (task: TaskChange) => send<Task>("POST", "/tasks", { ...task, timezone: timezone() }),
    change: (id: string, change: TaskChange) =>
      send<Task>("PATCH", `/tasks/${id}`, { ...change, timezone: timezone() }),
    remove: (id: string, later = false) => send<void>("DELETE", `/tasks/${id}${later ? "?later=true" : ""}`),
    removeCompleted: () => send<void>("DELETE", "/tasks/completed"),
    addSection: (details: SectionDetails) => send<TaskSection>("POST", "/tasks/sections", details),
    changeSection: (id: string, details: SectionDetails) =>
      send<TaskSection>("PATCH", `/tasks/sections/${id}`, details),
    removeSection: (id: string) => send<void>("DELETE", `/tasks/sections/${id}`),
  },
  habits: {
    all: () => request<Habit[]>("/habits"),
    add: (habit: HabitFields) => send<{ id: string }>("POST", "/habits", { ...habit, timezone: timezone() }),
    change: (id: string, fields: Partial<HabitFields>) => send<void>("PATCH", `/habits/${id}`, { ...fields, timezone: timezone() }),
    mark: (id: string, marks: Record<string, number>) => send<void>("PUT", `/habits/${id}/marks`, { marks }),
    remove: (id: string) => send<void>("DELETE", `/habits/${id}`),
  },
  expenses: {
    month: (month: string) => request<Book>(`/expenses/months/${month}`),
    search: (query: string) => send<Entry[]>("POST", "/expenses/search", { query }),
    add: (entry: EntryFields & { repeat?: EntryRepeat | null; rule_id?: string | null }) =>
      send<Entry>("POST", "/expenses/entries", { ...entry, timezone: timezone() }),
    change: (id: string, fields: Partial<EntryFields>) => send<Entry>("PATCH", `/expenses/entries/${id}`, fields),
    remove: (id: string) => send<void>("DELETE", `/expenses/entries/${id}`),
    changeRule: (id: string, fields: Partial<Omit<Rule, "id">>) => send<Rule>("PATCH", `/expenses/rules/${id}`, fields),
    removeRule: (id: string) => send<void>("DELETE", `/expenses/rules/${id}`),
    addCategory: (details: CategoryDetails) => send<Category>("POST", "/expenses/categories", details),
    changeCategory: (id: string, details: CategoryDetails) => send<Category>("PUT", `/expenses/categories/${id}`, details),
    removeCategory: (id: string) => send<void>("DELETE", `/expenses/categories/${id}`),
    setBudget: (category: string, amount: number | null) => send<void>("PUT", "/expenses/budgets", { category, amount }),
    setCurrency: (currency: string) => send<void>("PUT", "/expenses/preferences", { currency }),
  },
  fitness: {
    all: () => request<Fitness>("/fitness"),
    /** Adds it, or replaces what has its id. */
    put: (kind: "workouts" | "routines" | "food", { id, ...fields }: Workout | Routine | Food) => send<void>("PUT", `/fitness/${kind}/${id}`, fields),
    remove: (kind: "workouts" | "routines" | "food", id: string) => send<void>("DELETE", `/fitness/${kind}/${id}`),
    weigh: (day: string, kg: number | null) => send<void>("PUT", `/fitness/weights/${day}`, { kg }),
    setGoals: (goals: FitnessGoals) => send<void>("PUT", "/fitness/goals", goals),
  },
  jobs: {
    all: () => request<Job[]>("/jobs"),
    add: (job: Partial<JobFields>) => send<Job>("POST", "/jobs", { ...job, timezone: timezone() }),
    change: (id: string, fields: Partial<JobFields>) => send<Job>("PATCH", `/jobs/${id}`, { ...fields, timezone: timezone() }),
    remove: (id: string) => send<void>("DELETE", `/jobs/${id}`),
    finishEvent: (id: string, result: EventResult) => send<Job>("POST", `/jobs/${id}/event`, { result }),
    addNote: (id: string, note: { text: string; day: string }) => send<Job>("POST", `/jobs/${id}/timeline`, note),
    changeMoment: (id: string, moment: string, change: { text?: string; day?: string }) =>
      send<Job>("PATCH", `/jobs/${id}/timeline/${moment}`, change),
    removeMoment: (id: string, moment: string) => send<Job>("DELETE", `/jobs/${id}/timeline/${moment}`),
  },
  reviews: {
    one: (week: string) => request<Review>(`/reviews/${week}?timezone=${encodeURIComponent(timezone())}`),
    setAutomatic: (on: boolean) => send<void>("PUT", "/reviews/automatic", { on, timezone: timezone() }),
  },
  news: {
    all: () => request<Story[]>("/news"),
    unseen: () => request<{ count: number }>("/news/unseen"),
    see: (ids: string[]) => send<void>("POST", "/news/seen", { ids }),
    change: (id: string, change: { seen?: boolean; saved?: boolean }) => send<Story>("PATCH", `/news/${id}`, change),
    remove: (id: string) => send<void>("DELETE", `/news/${id}`),
  },
  notes: {
    all: () => request<NoteSummary[]>("/notes"),
    one: (id: string) => request<Note>(`/notes/${id}`),
    search: (query: string) => send<string[]>("POST", "/notes/search", { query }),
    /** `save` is the same when it is sent again. Goes on when the page is closed, if it is short enough for that. */
    save: (id: string, details: { version: number; save: string; change: NoteFields }) => {
      const body = JSON.stringify(details);
      return request<NoteSummary>(`/notes/${id}`, { method: "PUT", body, keepalive: body.length < MAX_KEEPALIVE });
    },
    remove: (id: string) => send<void>("DELETE", `/notes/${id}`),
    emptyTrash: () => send<void>("DELETE", "/notes/trash"),
  },
  info: () => request<BotInfo>("/chat/info"),
  updates: (since: number | null, signal: AbortSignal) =>
    request<Updates>(`/chat/updates${since === null ? "" : `?since=${since}`}`, { signal }),
  unread: () => request<{ count: number }>("/chat/unread"),
  history: (before?: number, limit = 50) =>
    request<History>(`/chat/messages?limit=${limit}${before ? `&before=${before}` : ""}`),
  search: (query: string) => send<Message[]>("POST", "/chat/search", { query }),
  send: (text: string, replyTo: number | null) =>
    send<Message>("POST", "/chat/messages", { text, reply_to: replyTo }),
  upload,
  edit: (id: number, text: string) => send<Message>("PATCH", `/chat/messages/${id}`, { text }),
  remove: (id: number) => send<void>("DELETE", `/chat/messages/${id}`),
  react: (id: number, emoji: string | null) =>
    send<Message>("PUT", `/chat/messages/${id}/reaction`, { emoji }),
  read: (upTo: number) => send<void>("POST", "/chat/read", { up_to: upTo }),
  press: (id: number, row: number, column: number) =>
    send<{ notice: string | null }>("POST", `/chat/messages/${id}/press`, { row, column }),
};

export const avatarUrl = (bot: Bot) => `/api/chat/avatar?bot=${bot.username}`;
const base = (id: number) => `/api/chat/messages/${id}`;
/** The key changes when the bot swaps the file, so an old copy is never shown from cache. */
export const mediaUrl = (m: Message) => `${base(m.id)}/media?v=${m.media!.key}`;
export const downloadUrl = (m: Message) => `${mediaUrl(m)}&download=true`;
export const thumbUrl = (m: Message) => `${base(m.id)}/thumb?v=${m.media!.key}`;
export const previewUrl = (m: Message) =>
  `${base(m.id)}/preview?v=${encodeURIComponent(m.preview!.url)}`;

export const EXPORT_URL = "/api/expenses/export";
export const JOBS_EXPORT_URL = "/api/jobs/export";
