import { Mark, mergeAttributes, type Extensions } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { COLOURS } from "../ui/CategoryIcon";

export const lowlight = createLowlight(common);
export const LANGUAGES: Record<string, string> = {
  c: "C", cpp: "C++", java: "Java", python: "Python", javascript: "JavaScript", typescript: "TypeScript", sql: "SQL", bash: "Shell",
  go: "Go", rust: "Rust", kotlin: "Kotlin", csharp: "C#", php: "PHP", xml: "HTML", css: "CSS", json: "JSON", yaml: "YAML", markdown: "Markdown",
};

/** Colours are kept by name, so that they fit every theme. */
const colour = {
  default: "yellow",
  parseHTML: (element: HTMLElement) => COLOURS.find((c) => c === element.dataset.colour) ?? "yellow",
  renderHTML: ({ colour }: { colour?: string }) => ({ "data-colour": colour, class: `c-${COLOURS.includes(colour ?? "") ? colour : "yellow"}` }),
};
const Marker = Highlight.extend({ addAttributes: () => ({ colour }) });

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textColour: { setTextColour: (colour: string) => ReturnType; unsetTextColour: () => ReturnType };
  }
}
const TextColour = Mark.create({
  name: "textColour",
  addAttributes: () => ({ colour }),
  parseHTML: () => [{ tag: "span[data-colour]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: "text-colour" }), 0],
  addCommands() {
    return {
      setTextColour: (name) => ({ commands }) => commands.setMark(this.name, { colour: name }),
      unsetTextColour: () => ({ commands }) => commands.unsetMark(this.name),
    };
  },
  // Markdown has no colours. The text itself stays.
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});

export const extensions = (): Extensions => [
  StarterKit.configure({
    codeBlock: false,
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, defaultProtocol: "https", HTMLAttributes: { target: "_blank", rel: "noopener noreferrer nofollow" } },
  }),
  CodeBlockLowlight.configure({ lowlight, enableTabIndentation: true, tabSize: 2 }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: false } }),
  Details.configure({ persist: true }),
  DetailsSummary,
  DetailsContent,
  TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right"] }),
  Subscript,
  Superscript,
  Marker,
  TextColour,
  CharacterCount,
  Placeholder.configure({
    placeholder: ({ node }) => (node.type.name === "heading" ? "Heading" : node.type.name === "detailsSummary" ? "Title of the toggle" : "Write something, or type / for more"),
  }),
  Markdown,
];
