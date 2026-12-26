import type { NoteDoc, NoteFields, NoteLine, NoteSummary } from "./types";

export const EMPTY: NoteDoc = { type: "doc", content: [{ type: "paragraph" }] };
const PREVIEW = 280;
const LINES = new Set(["paragraph", "heading", "codeBlock", "detailsSummary", "horizontalRule"]);

export const newId = () => crypto.randomUUID().replaceAll("-", "");

/** The plain text with a line for each block, and its checks. The same as read_content in backend/app/notes.py. */
export function readContent(content: NoteDoc) {
  let text = "";
  let [done, todo] = [0, 0];
  const walk = (node: NoteDoc) => {
    if (node.type === "text") text += node.text ?? "";
    else if (node.type === "hardBreak") text += "\n";
    else if (node.type === "taskItem") { todo++; if (node.attrs?.checked) done++; }
    node.content?.forEach(walk);
    if (LINES.has(node.type ?? "")) text += "\n";
  };
  walk(content);
  return { text: text.split("\n").map((line) => line.trim()).filter(Boolean).join("\n"), done, todo };
}

/** The note as it will be after a change. */
export function applyChange(note: NoteSummary, { content, trashed, ...fields }: NoteFields): NoteSummary {
  const now = new Date().toISOString();
  const next = { ...note, ...fields };
  if (content) {
    const { text, done, todo } = readContent(content);
    Object.assign(next, { preview: text.slice(0, PREVIEW), done, todo });
  }
  if (content || fields.title !== undefined) next.edited_at = now;
  if (trashed !== undefined) next.trashed_at = trashed ? now : null;
  return next;
}

export const blankNote = (id: string): NoteSummary => ({
  id, title: "", preview: "", lines: [], done: 0, todo: 0, labels: [], colour: null, pinned: false, version: 0,
  created_at: new Date().toISOString(), edited_at: new Date().toISOString(), trashed_at: null,
});

export const nameOf = (note: Pick<NoteSummary, "title" | "preview">) => note.title || note.preview.split("\n")[0] || "Empty note";

/** What a card shows under the name. Without a title, the first line is already up there. */
export function linesOf(note: NoteSummary): NoteLine[] {
  const lines = note.lines.length || !note.preview ? note.lines
    : note.preview.split("\n").map((text): NoteLine => ({ kind: "text", text, depth: 0, number: null }));
  return note.title ? lines : lines.slice(lines.findIndex((line) => line.text) + 1);
}

export const ORDERS = { edited: "Last changed", created: "Newest", title: "By title" };
export type Order = keyof typeof ORDERS;
export const inOrder = (notes: NoteSummary[], order: Order) => [...notes].sort((a, b) =>
  order === "title" ? nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true })
    : order === "created" ? b.created_at.localeCompare(a.created_at) : b.edited_at.localeCompare(a.edited_at));

/** Every label with how many notes have it, the most used first. */
export function labelsOf(notes: NoteSummary[]) {
  const counts = new Map<string, number>();
  for (const label of notes.flatMap((n) => n.labels)) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
