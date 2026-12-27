import type { Reaction } from "./types";

/** The reactions as they will be once yours is `emoji`, or none. You have one on a message. */
export function withReaction(reactions: Reaction[], emoji: string | null): Reaction[] {
  const others = reactions
    .map((r) => (r.mine ? { ...r, mine: false, count: r.count - 1 } : r))
    .filter((r) => r.count > 0 || r.emoji === emoji);
  if (!emoji) return others;
  if (!others.some((r) => r.emoji === emoji)) return [...others, { emoji, count: 1, mine: true }];
  return others.map((r) => (r.emoji === emoji ? { ...r, mine: true, count: r.count + 1 } : r));
}
