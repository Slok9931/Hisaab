import type { ChainedCommands } from "@tiptap/core";
import type { IconName } from "./icons";

export interface Block {
  name: string;
  hint: string;
  icon: IconName;
  /** Other words to find it by. */
  words: string;
  run: (chain: ChainedCommands) => ChainedCommands;
}

/** What a line can become, for the / menu and the Insert button. */
export const BLOCKS: Block[] = [
  { name: "Text", hint: "Plain", icon: "text", words: "paragraph normal", run: (c) => c.setParagraph() },
  { name: "Large heading", hint: "#", icon: "h1", words: "h1 title", run: (c) => c.setHeading({ level: 1 }) },
  { name: "Heading", hint: "##", icon: "h2", words: "h2 subtitle", run: (c) => c.setHeading({ level: 2 }) },
  { name: "Small heading", hint: "###", icon: "h3", words: "h3", run: (c) => c.setHeading({ level: 3 }) },
  { name: "Checklist", hint: "[ ]", icon: "checks", words: "todo task check", run: (c) => c.toggleTaskList() },
  { name: "Bullet list", hint: "-", icon: "bullets", words: "unordered points", run: (c) => c.toggleBulletList() },
  { name: "Numbered list", hint: "1.", icon: "numbers", words: "ordered", run: (c) => c.toggleOrderedList() },
  { name: "Quote", hint: ">", icon: "quote", words: "blockquote citation", run: (c) => c.toggleBlockquote() },
  { name: "Code", hint: "```", icon: "codeBlock", words: "block program snippet", run: (c) => c.toggleCodeBlock() },
  { name: "Toggle", hint: "Folds away", icon: "toggle", words: "details collapse fold spoiler", run: (c) => c.setDetails() },
  { name: "Table", hint: "3 × 3", icon: "table", words: "grid rows columns", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  { name: "Divider", hint: "---", icon: "divider", words: "line rule separator", run: (c) => c.setHorizontalRule() },
];
export const findBlocks = (query: string) => {
  const text = query.toLowerCase();
  return BLOCKS.filter((b) => `${b.name} ${b.words}`.toLowerCase().split(" ").some((word) => word.startsWith(text)) || b.name.toLowerCase().includes(text));
};

/** To start with, as Markdown. */
export const TEMPLATES = [
  { name: "Checklist", icon: "checks", title: "", text: "- [ ] " },
  { name: "Lecture", icon: "h2", title: "Lecture: ", text: "## Main ideas\n\n- \n\n## Definitions\n\n- \n\n## Questions\n\n- [ ] " },
  { name: "Interview", icon: "quote", title: "Interview at ", text: "**Role:** \n\n**Round:** \n\n## Questions they asked\n\n1. \n\n## What went well\n\n- \n\n## Revise before the next one\n\n- [ ] " },
  { name: "Coding problem", icon: "codeBlock", title: "", text: "**Link:** \n\n**Pattern:** \n\n## Idea\n\n\n\n## Solution\n\n```cpp\n\n```\n\n**Time:** O(n)  **Space:** O(1)\n\n## Mistakes I made\n\n- " },
] as const;
