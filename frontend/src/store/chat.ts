import { createAction, type UnknownAction } from "@reduxjs/toolkit";
import type { BotInfo, History, Message, Updates } from "../types";

/** How much of a long conversation stays when you leave the chat. */
const KEEP = 100;
const JUST_SENT_MS = 10_000;

export interface Chat {
  messages: Message[];
  hasMore: boolean;
  /** Whether the newest messages have been loaded once. */
  loaded: boolean;
  info: BotInfo;
  live: Pick<Updates, "typing" | "draft" | "read_up_to">;
  /** Grows with every new Telegram connection, so that late answers for the last one are ignored. */
  connection: number;
}

const QUIET = { typing: false, draft: null };
const empty: Chat = {
  messages: [], hasMore: false, loaded: false, info: { commands: [], reactions: [] },
  live: { ...QUIET, read_up_to: 0 }, connection: 0,
};

/** Too much arrived while away: start again rather than leave a silent gap. */
const hasGap = (current: Message[], page: History) =>
  page.has_more && !!page.messages.length && (current.at(-1)?.id ?? 0) < page.messages[0].id;

/** Folds the newest page into what is on screen, keeping older pages already loaded. */
function mergeLatest(current: Message[], page: History): Message[] {
  const { messages } = page;
  if (hasGap(current, page)) return messages;
  const first = messages[0]?.id ?? 0;
  const last = messages.at(-1)?.id ?? 0;
  // A message sent a moment ago may be missing from this page. Anything else newer was deleted.
  const justSent = (m: Message) =>
    m.id > last && m.outgoing && Date.now() - Date.parse(m.sent_at) < JUST_SENT_MS;
  return [...current.filter((m) => m.id < first), ...messages, ...current.filter(justSent)];
}

export const chatChanged = createAction<Partial<Omit<Chat, "connection">>>("chat/changed");
/** The newest page has come. `deleted` are messages it may still have. */
export const newestLoaded = createAction<{ page: History; deleted?: ReadonlySet<number> }>("chat/newestLoaded");
export const chatLeft = createAction("chat/left");
/** Another Telegram account may come next. */
export const chatForgotten = createAction("chat/forgotten");

/** A plain reducer, as Immer's copies are slow with long conversations. */
export function chat(state: Chat = empty, action: UnknownAction): Chat {
  if (chatChanged.match(action)) return { ...state, ...action.payload };
  if (newestLoaded.match(action)) {
    const { page, deleted } = action.payload;
    return {
      ...state,
      messages: mergeLatest(state.messages, page).filter((m) => !deleted?.has(m.id)),
      hasMore: !state.loaded || hasGap(state.messages, page) ? page.has_more : state.hasMore,
      loaded: true,
    };
  }
  if (chatLeft.match(action)) {
    return {
      ...state,
      live: { ...state.live, ...QUIET },
      messages: state.messages.slice(-KEEP),
      hasMore: state.hasMore || state.messages.length > KEEP,
    };
  }
  if (chatForgotten.match(action)) return { ...empty, connection: state.connection + 1 };
  return state;
}
