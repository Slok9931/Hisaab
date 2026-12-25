import { api, ApiError, errorMessage } from "../api";
import { applyChange, blankNote, EMPTY, newId } from "../notes";
import type { Note, NoteDoc, NoteFields } from "../types";
import type { AnyDispatch, AppThunk } from "./index";
import { noteLoaded, noteSaved, noteStatus, noteWritten } from "./notebook";
import { notes } from "./resources";
import { signedOut } from "./session";
import { unsaved, type Unsaved } from "./unsaved";

// Notes save themselves. Every change goes through here, so it is saved also after you leave the
// note, and sent again when there was no connection. One request at a time for each note.

const SETTLE_MS = 700;
const RETRY_MS = 5000;

/** The text as the server last had it, to see whether another device changed that or only, say, the colour. */
const known = new Map<string, { title: string; content: string }>();
const remember = (id: string, { title = known.get(id)?.title ?? "", content }: { title?: string; content?: NoteDoc }) =>
  known.set(id, { title, content: content ? JSON.stringify(content) : known.get(id)?.content ?? "" });

/** Editors hand over what they waited with. */
export const writers = new Set<() => void>();

/** Titles are stored without extra spaces. */
const oneLine = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");
const isWritten = (change: NoteFields) => change.title !== undefined || change.content !== undefined;

const show = (id: string, change: NoteFields) => notes.set((list) => (list.some((n) => n.id === id)
  ? list.map((n) => (n.id === id ? applyChange(n, change) : n))
  : [applyChange(blankNote(id), change), ...list]));

function schedule(id: string, dispatch: AnyDispatch, ms = SETTLE_MS) {
  const waiting = unsaved.get(id);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  waiting.timer = setTimeout(() => void dispatch(send(id)), ms);
}

/** Changes a note. Shows at once. */
export const editNote = (id: string, change: NoteFields): AppThunk<void> => (dispatch, getState) => {
  const { notes: { data }, notebook: { open } } = getState();
  let waiting = unsaved.get(id);
  if (!waiting) {
    const summary = data?.find((n) => n.id === id);
    const base = (isWritten(change) ? open[id]?.version : undefined) ?? summary?.version ?? open[id]?.version ?? 0;
    waiting = { base, next: {}, sent: null, running: false };
    unsaved.set(id, waiting);
  }
  Object.assign(waiting.next, change);
  if (isWritten(change)) dispatch(noteWritten({ id, ...(change.title !== undefined && { title: change.title }), ...(change.content && { content: change.content }) }));
  dispatch(show(id, change));
  if (waiting.other) return;
  dispatch(noteStatus({ id, status: { state: "saving" } }));
  schedule(id, dispatch);
};

/** Puts what couldn't be sent back with the rest. */
function takeBack(waiting: Unsaved) {
  waiting.next = { ...waiting.sent?.change, ...waiting.next };
  waiting.sent = null;
}

function settled(id: string, dispatch: AnyDispatch) {
  clearTimeout(unsaved.get(id)?.timer);
  unsaved.delete(id);
  dispatch(noteStatus({ id }));
}

const send = (id: string): AppThunk<Promise<void>> => async (dispatch, getState) => {
  const waiting = unsaved.get(id);
  if (!waiting || waiting.running || waiting.other || getState().session.status !== "signedIn") return;
  clearTimeout(waiting.timer);
  if (!waiting.sent) {
    // What matters is which text you changed, also if only the list knows of a newer one so far.
    if (isWritten(waiting.next)) waiting.base = getState().notebook.open[id]?.version ?? waiting.base;
    waiting.sent = { save: newId(), change: waiting.next };
    waiting.next = {};
  }
  const { base, sent } = waiting;
  waiting.running = true;
  try {
    const saved = await api.notes.save(id, { version: base, ...sent });
    waiting.running = false;
    if (unsaved.get(id) !== waiting) return; // It was deleted meanwhile.
    remember(id, sent.change);
    waiting.sent = null;
    waiting.base = saved.version;
    const more = Object.keys(waiting.next).length > 0;
    if (more) schedule(id, dispatch);
    else settled(id, dispatch);
    dispatch(noteSaved({ id, from: base, version: saved.version }));
    dispatch(notes.set((list) => {
      const shown = more ? applyChange(saved, waiting.next) : saved;
      return list.some((n) => n.id === id) ? list.map((n) => (n.id === id ? shown : n)) : [shown, ...list];
    }));
  } catch (cause) {
    waiting.running = false;
    if (unsaved.get(id) !== waiting) return;
    const status = cause instanceof ApiError ? cause.status : 0;
    if (status === 401) return void dispatch(signedOut());
    if (status === 409) return dispatch(compare(id));
    if (status === 404) return dispatch(writeAgain(id));
    const refused = status >= 400 && status < 500 && status !== 429;
    if (refused) takeBack(waiting); // It has to become shorter, for example.
    else schedule(id, dispatch, RETRY_MS);
    dispatch(noteStatus({ id, status: { state: "failed", message: refused ? errorMessage(cause) : "Not saved yet. Trying again" } }));
  }
};

/** Another device was first. Asks you only if both changed the text. */
const compare = (id: string): AppThunk<Promise<void>> => async (dispatch) => {
  const waiting = unsaved.get(id);
  if (!waiting) return;
  let other: Note;
  try {
    other = await api.notes.one(id);
  } catch {
    schedule(id, dispatch, RETRY_MS);
    return;
  }
  takeBack(waiting);
  const before = known.get(id);
  const same = before && oneLine(before.title) === other.title && before.content === JSON.stringify(other.content);
  if (same || !isWritten(waiting.next)) {
    if (same) dispatch(noteSaved({ id, from: waiting.base, version: other.version }));
    waiting.base = other.version;
    return dispatch(send(id));
  }
  waiting.other = other;
  dispatch(noteStatus({ id, status: { state: "conflict" } }));
};

/** It was deleted elsewhere while you were writing. Your text matters more. */
const writeAgain = (id: string): AppThunk<Promise<void>> => async (dispatch, getState) => {
  const waiting = unsaved.get(id);
  const { notes: { data }, notebook: { open } } = getState();
  const summary = data?.find((n) => n.id === id);
  if (!waiting || !open[id] || !summary) {
    settled(id, dispatch);
    return dispatch(notes.load(undefined, { fresh: true }));
  }
  const { labels, colour, pinned } = summary;
  waiting.next = { title: open[id].title, content: open[id].content, labels, colour, pinned };
  waiting.sent = null;
  dispatch(noteSaved({ id, from: open[id].version, version: 0 }));
  waiting.base = 0;
  return dispatch(send(id));
};

/** After both changed the text: yours, or what the other device made of it. */
export const settle = (id: string, keep: "mine" | "theirs"): AppThunk<void> => (dispatch) => {
  const waiting = unsaved.get(id);
  if (!waiting?.other) return;
  const { content, ...summary } = waiting.other;
  waiting.other = undefined;
  if (keep === "mine") {
    dispatch(noteSaved({ id, from: waiting.base, version: summary.version }));
    waiting.base = summary.version;
    dispatch(noteStatus({ id, status: { state: "saving" } }));
    return void dispatch(send(id));
  }
  settled(id, dispatch);
  remember(id, { title: summary.title, content });
  dispatch(noteLoaded({ id, title: summary.title, content, version: summary.version }));
  dispatch(notes.set((list) => list.map((n) => (n.id === id ? summary : n))));
};

/** Gets the text of a note. Resolves to whether it is there. */
export const openNote = (id: string): AppThunk<Promise<"ready" | "gone" | "offline">> => async (dispatch, getState) => {
  try {
    const { content, title, version } = await api.notes.one(id);
    writers.forEach((write) => write());
    if (unsaved.has(id) && getState().notebook.open[id]) return "ready"; // What you wrote meanwhile is newer.
    remember(id, { title, content });
    dispatch(noteLoaded({ id, title, content, version }));
    return "ready";
  } catch (cause) {
    const status = cause instanceof ApiError ? cause.status : 0;
    if (status === 401) dispatch(signedOut());
    return status === 404 || status === 422 ? "gone" : "offline";
  }
};

/** A new note, which is saved once there is something in it. Returns its id. */
export const newNote = (start: NoteFields = {}): AppThunk<string> => (dispatch) => {
  const id = newId();
  dispatch(noteLoaded({ id, title: start.title ?? "", content: start.content ?? EMPTY, version: 0 }));
  if (Object.keys(start).length) dispatch(editNote(id, start));
  return id;
};

/** For good. */
export const removeNotes = (ids: string[], request: () => Promise<unknown>): AppThunk<void> => (dispatch) => {
  for (const id of ids) settled(id, dispatch);
  void dispatch(notes.save(() => undefined, request, (list) => list.filter((n) => !ids.includes(n.id))));
};

export const saveNow = (): AppThunk<void> => (dispatch) => {
  writers.forEach((write) => write());
  for (const id of unsaved.keys()) void dispatch(send(id));
};

/** Saves when you leave, and asks you to stay if that can't work. */
export function saveBeforeLeaving(dispatch: AnyDispatch) {
  const save = () => dispatch(saveNow());
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
  addEventListener("pagehide", save);
  addEventListener("online", save);
  addEventListener("beforeunload", (event) => {
    save();
    const lost = [...unsaved.values()].some((w) => w.other || !w.sent || Object.keys(w.next).length > 0
      || JSON.stringify(w.sent).length > 19_000);
    if (lost) event.preventDefault();
  });
}

/** Before signing out: waits a moment for what is still being saved. */
export const allSaved = (): AppThunk<Promise<void>> => async (dispatch) => {
  dispatch(saveNow());
  for (let i = 0; i < 30 && unsaved.size; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (i % 5 === 4) dispatch(saveNow());
  }
};
