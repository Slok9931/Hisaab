import { addDays, toDate, toDay, today } from "./tasks";
import type { Importance, Message, Story } from "./types";

export const IMPORTANCE: Record<Importance, { name: string; colour: string; means: string }> = {
  high: { name: "High", colour: "red", means: "Worth reading now" },
  medium: { name: "Medium", colour: "blue", means: "Worth knowing" },
  low: { name: "Low", colour: "grey", means: "Only if you have time" },
};

/** The day it happened, or otherwise the day it arrived. */
export const dayOf = (story: Story) => story.day ?? toDay(new Date(story.added_at));

const RANK: Record<Importance, number> = { high: 0, medium: 1, low: 2 };
/** What matters most first, and of that the newest. */
export const byImportance = (a: Story, b: Story) => RANK[a.importance] - RANK[b.importance] || b.added_at.localeCompare(a.added_at);
/** The newest day first, and in a day what matters most. */
export const byDayAndImportance = (a: Story, b: Story) =>
  dayOf(b).localeCompare(dayOf(a)) || RANK[a.importance] - RANK[b.importance] || b.added_at.localeCompare(a.added_at);

/** "10:42 AM" for today, "Yesterday" or "3 Dec" before. */
export function whenAdded(story: Story) {
  const at = new Date(story.added_at);
  const day = toDay(at);
  if (day === today()) return at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (day === addDays(today(), -1)) return "Yesterday";
  return toDate(day).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Who it is from: the source, or the site of the link. */
export function sourceOf(story: Story) {
  if (story.source || !story.url) return story.source;
  return new URL(story.url).hostname.replace(/^www\./, "");
}

export function found(story: Story, words: string[]) {
  const text = [story.title, story.what, story.why, story.topic, sourceOf(story)].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** The first line of a message that adds stories, see read_stories in backend/app/news.py. */
const NEWS_BLOCK = /^\W{0,4}#news\b/im;

const isNews = (message: Message) => NEWS_BLOCK.test(message.text);

/** Leaves out what the bot writes to add stories, which the News page shows instead. */
export function withoutNews(messages: Message[]) {
  const hidden = new Set(messages.filter(isNews).map((m) => m.id));
  if (!hidden.size) return messages;
  return messages
    .filter((m) => !hidden.has(m.id))
    .map((m) => (m.reply_to && hidden.has(m.reply_to) ? { ...m, reply_to: null } : m));
}
