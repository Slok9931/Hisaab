import type {
  BotInfo, History, Message, PendingMessage, SendMode, Updates, User,
} from "./types";

export const MAX_FILE_MB = 50;
export const MAX_CAPTION = 1024;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const toError = (status: number, body: { detail?: unknown } | null) =>
  new ApiError(status, typeof body?.detail === "string" ? body.detail : "Something went wrong");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Requested-With": "hisaab" },
  });
  if (!response.ok) throw toError(response.status, await response.json().catch(() => null));
  return response.status === 204 ? (undefined as T) : response.json();
}

const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body ? JSON.stringify(body) : undefined });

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
  logout: () => send<void>("POST", "/auth/logout"),
  info: () => request<BotInfo>("/chat/info"),
  updates: (since: number | null, signal: AbortSignal) =>
    request<Updates>(`/chat/updates${since === null ? "" : `?since=${since}`}`, { signal }),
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

export const avatarUrl = "/api/chat/avatar";
const base = (id: number) => `/api/chat/messages/${id}`;
/** The key changes when the bot swaps the file, so an old copy is never shown from cache. */
export const mediaUrl = (m: Message) => `${base(m.id)}/media?v=${m.media!.key}`;
export const downloadUrl = (m: Message) => `${mediaUrl(m)}&download=true`;
export const thumbUrl = (m: Message) => `${base(m.id)}/thumb?v=${m.media!.key}`;
export const previewUrl = (m: Message) =>
  `${base(m.id)}/preview?v=${encodeURIComponent(m.preview!.url)}`;
