import type { History, Message, User } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Requested-With": "hisaab" },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : "Something went wrong";
    throw new ApiError(response.status, detail);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });

export const api = {
  me: () => request<User>("/auth/me"),
  logout: () => post<void>("/auth/logout"),
  history: (before?: number) =>
    request<History>(`/chat/messages${before ? `?before=${before}` : ""}`),
  send: (text: string) => post<Message>("/chat/messages", { text }),
  press: (id: number, row: number, column: number) =>
    post<{ notice: string | null }>(`/chat/messages/${id}/press`, { row, column }),
};
