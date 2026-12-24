import { NEWS_FORMAT } from "./news";
import type { Entity } from "./types";

export type TopicId = "task" | "expense" | "job" | "news";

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
  news: {
    name: "News",
    placeholder: "What news do you want?",
    prompt: `This is about my News page in Hisaab, ${SITE}#news. Remember this for the future too: all news you have for me goes there. To add a story, send it as its own message here in exactly this format:\n\n${NEWS_FORMAT}`,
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
