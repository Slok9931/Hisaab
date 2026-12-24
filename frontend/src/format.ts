import { readTopic, TOPICS } from "./topics";
import type { Message } from "./types";

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const formatFull = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: "full", timeStyle: "short" });

export function dayLabel(iso: string) {
  const day = new Date(iso).toDateString();
  if (day === new Date().toDateString()) return "Today";
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return "Yesterday";
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function formatDuration(seconds: number) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Asks for the colour emoji: Telegram sends some, such as ❤, as plain text symbols. */
export const colourEmoji = (emoji: string) =>
  /\p{Emoji_Presentation}|\uFE0F|\u200D/u.test(emoji) ? emoji : `${emoji}\uFE0F`;

const KIND_LABELS = {
  photo: "Photo", video: "Video", gif: "GIF", round: "Video message",
  voice: "Voice message", audio: "Audio", sticker: "Sticker", file: "File",
};

/** One line that stands for a message in replies and search results. */
export function summary(message: Message) {
  const { text, topic } = readTopic(message);
  if (text) return text;
  const { media, extra } = message;
  if (media?.kind === "file") return media.name ?? "File";
  return media ? KIND_LABELS[media.kind] : (extra?.label ?? (topic ? TOPICS[topic].name : "Message"));
}
