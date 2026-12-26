import type { Entity, Message } from "./types";

export type TopicId = "task" | "expense" | "job" | "note" | "gym" | "diet";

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
    placeholder: "Spent or earned?",
    prompt: onSite("expenses", "my expenses, income and budgets"),
  },
  job: {
    name: "Job",
    placeholder: "Which job, what news?",
    prompt: onSite("jobs", "my job applications"),
  },
  note: {
    name: "Note",
    placeholder: "What to write down?",
    prompt: onSite("notes", "my notes"),
  },
  gym: {
    name: "Gym",
    placeholder: "What did you train?",
    prompt: onSite("fitness/workouts", "my workouts and gym routines"),
  },
  diet: {
    name: "Diet",
    placeholder: "What did you eat?",
    prompt: onSite("fitness/food", "my meals and their calories"),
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

/** What Hisaab tells the bot by itself, see SETUP in backend/app/messages.py. */
const SETUP = "[Hisaab: Setup]";
/** How a message starts that adds stories or the note about a week, see news.py and reviews.py in backend/app. */
const NEWS = /^\W{0,4}#news\b/im;
const REVIEW = /^\W{0,4}#review\b/im;

/** Whether the bot writes this for another page, and not for the chat. */
export const isForAPage = (text: string) => NEWS.test(text) || REVIEW.test(text);
const isHidden = ({ outgoing, text }: Message) =>
  outgoing ? text.startsWith(SETUP) || NEWS.test(text) : isForAPage(text);

/** Leaves out what Hisaab and the bot tell each other, also where an answer quotes it. */
export function shownInChat(messages: Message[]) {
  const hidden = new Set(messages.filter(isHidden).map((m) => m.id));
  if (!hidden.size) return messages;
  return messages
    .filter((m) => !hidden.has(m.id))
    .map((m) => (m.reply_to && hidden.has(m.reply_to) ? { ...m, reply_to: null } : m));
}

/** Whether any of the bot's last `count` messages is one the chat shows. */
export const anyShown = (messages: Message[], count: number) =>
  count > 0 && messages.filter((m) => !m.outgoing).slice(-count).some((m) => !isHidden(m));
