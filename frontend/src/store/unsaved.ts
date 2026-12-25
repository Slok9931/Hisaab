import type { Note, NoteFields } from "../types";

/** Changes to a note that the server doesn't have yet. */
export interface Unsaved {
  /** The version that was changed. */
  base: number;
  /** What to send next. */
  next: NoteFields;
  /** What is on its way, or gets sent again if there was no answer. */
  sent: { save: string; change: NoteFields } | null;
  running: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** What another device made of it in the meantime. You choose. */
  other?: Note;
}

export const unsaved = new Map<string, Unsaved>();
