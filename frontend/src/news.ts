import { addDays, toDate, toDay, today } from "./tasks";
import type { Importance, Story } from "./types";

export const IMPORTANCE: Record<Importance, { name: string; colour: string; means: string }> = {
  high: { name: "High", colour: "red", means: "Worth reading now" },
  medium: { name: "Medium", colour: "blue", means: "Worth knowing" },
  low: { name: "Low", colour: "grey", means: "Only if you have time" },
};

/** The day it happened, or otherwise the day it arrived. */
export const dayOf = (story: Story) => story.day ?? toDay(new Date(story.added_at));

const RANK: Record<Importance, number> = { high: 0, medium: 1, low: 2 };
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

/** What to tell the bot. The server reads this format, see backend/app/news.py. */
export const CHAT_INSTRUCTIONS = `From now on, whenever you have news for me, send each story as its own message here in exactly this format. It then appears on my News page and I get a notification.

#news
Title: <the headline>
What happened: <two or three sentences>
Why it matters: <why I should care>
Source: <who reported it>
Link: <the address of the story>
Importance: <High, Medium or Low>
Topic: <one or two words, such as AI or Placements>
Date: <the day it happened, as YYYY-MM-DD>

Send each story only once. Leave out a line if you don't know it.`;
