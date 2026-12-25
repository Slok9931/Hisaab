import { createAction, type UnknownAction } from "@reduxjs/toolkit";
import type { NoteDoc } from "../types";

export interface OpenNote {
  title: string;
  content: NoteDoc;
  /** The version this is, or that you are changing. */
  version: number;
  /** Changes when the text came from the server, and the editor has to show it. */
  stamp: number;
}
export interface NoteStatus {
  state: "saving" | "failed" | "conflict";
  message?: string;
}
export interface Notebook {
  open: Record<string, OpenNote>;
  status: Record<string, NoteStatus | undefined>;
}

export const noteLoaded = createAction<{ id: string; title: string; content: NoteDoc; version: number }>("notebook/loaded");
export const noteWritten = createAction<{ id: string; title?: string; content?: NoteDoc }>("notebook/written");
export const noteSaved = createAction<{ id: string; from: number; version: number }>("notebook/saved");
export const noteStatus = createAction<{ id: string; status?: NoteStatus }>("notebook/status");

let stamps = 0;

export function notebook(state: Notebook = { open: {}, status: {} }, action: UnknownAction): Notebook {
  const put = (id: string, note: OpenNote) => ({ ...state, open: { ...state.open, [id]: note } });
  if (noteLoaded.match(action)) {
    const { id, ...note } = action.payload;
    return put(id, { ...note, stamp: ++stamps });
  }
  if (noteWritten.match(action)) {
    const { id, ...written } = action.payload;
    return state.open[id] ? put(id, { ...state.open[id], ...written }) : state;
  }
  if (noteSaved.match(action)) {
    const { id, from, version } = action.payload;
    const note = state.open[id];
    // If it was older than what was changed, it still is.
    return note?.version === from ? put(id, { ...note, version }) : state;
  }
  if (noteStatus.match(action)) return { ...state, status: { ...state.status, [action.payload.id]: action.payload.status } };
  return state;
}
