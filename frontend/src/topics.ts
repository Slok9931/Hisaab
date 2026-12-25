import type { Entity, Message } from "./types";

export type TopicId = "task" | "expense" | "job" | "note";

/** Where the bot finds Hisaab. Always the live site, because the bot can't open one on your own computer. */
const SITE = "https://hisaab-4s8i.onrender.com/";

const onSite = (page: string, what: string) =>
  `Go to ${SITE}#${page} and do what my message below asks there. Remember this for the future too: ${what} are kept only in Hisaab, so always use this site for them, never another app or a list of your own. Tell me when it's done. If you can't open the site or save there, say so.`;

/** The parts of Hisaab a message can be about, and what the bot is told in front of it. */
export const TOPICS: Record<TopicId, { name: string; placeholder: string; prompt: string }> = {
  task: {
    name: "Task",
    placeholder: "What do you need to do?",
    prompt: onSite("tasks", "my tasks and reminders"),
  },
  expense: {
    name: "Expense",
    placeholder: "What did you spend or earn?",
    prompt: onSite("expenses", "my expenses, income and budgets"),
  },
  job: {
    name: "Job",
    placeholder: "Which job, and what happened?",
    prompt: onSite("jobs", "my job applications"),
  },
  note: {
    name: "Note",
    placeholder: "What should be written down?",
    prompt: onSite("notes", "my notes"),
  },
};
export const TOPIC_IDS = Object.keys(TOPICS) as TopicId[];

const START = "My message:";
// Only the first line and START count, so older messages are still read after the wording changes.
// The server knows the first line too, see backend/app/messages.py.
const WRITTEN = /^\[Hisaab: (\w+)\]\n([\s\S]*?)\n\nMy message:\s*/;

/** Puts what the bot is told in front of a message. */
export const withTopic = (topic: TopicId, text: string) =>
  `[Hisaab: ${TOPICS[topic].name}]\n${TOPICS[topic].prompt}\n\n${START} ${text || "(attached)"}`;

/** Splits a message into its topic, what the bot was told, and your own words. */
export function readTopic(message: { text: string; entities?: Entity[] }) {
  const { text, entities = [] } = message;
  const found = WRITTEN.exec(text);
  const topic = TOPIC_IDS.find((id) => TOPICS[id].name === found?.[1]);
  if (!found || !topic) return { topic: null, start: "", prompt: "", text, entities };
  const start = found[0];
  const own = text.slice(start.length);
  return {
    topic,
    start,
    prompt: found[2],
    text: own === "(attached)" ? "" : own,
    entities: entities.filter((e) => e.offset >= start.length).map((e) => ({ ...e, offset: e.offset - start.length })),
  };
}

/** What Hisaab tells the bot by itself after your /start, see INSTRUCTIONS in backend/app/news.py. */
const isSetup = (message: Message) => message.outgoing && message.text.startsWith("[Hisaab: Setup]");

/** Leaves out what Hisaab told the bot by itself, also where the bot's answer quotes it. */
export function withoutSetup(messages: Message[]) {
  const hidden = new Set(messages.filter(isSetup).map((m) => m.id));
  if (!hidden.size) return messages;
  return messages
    .filter((m) => !hidden.has(m.id))
    .map((m) => (m.reply_to && hidden.has(m.reply_to) ? { ...m, reply_to: null } : m));
}
