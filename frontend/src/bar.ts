import { useSyncExternalStore } from "react";
import type { Route } from "./hooks/useRoute";

export type Page = Route["page"];

/** Kept on the phone itself, like the theme. */
const KEY = "hisaab:bar";
/** More than this don't fit next to each other. */
export const MOST = 5;
export const FEWEST = 2;
const USUAL: Page[] = ["dashboard", "chat", "tasks", "expenses", "news"];
const ALL: Page[] = [...USUAL, "fitness", "jobs", "notes", "settings"];

function read(): Page[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(saved)) return USUAL;
    const pages = [...new Set(saved)].filter((page) => ALL.includes(page)).slice(0, MOST);
    return pages.length >= FEWEST ? pages : USUAL;
  } catch {
    return USUAL;
  }
}

let shown = read();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

/** The pages in the bar at the bottom of phones, in order. The others are behind More. */
export function setBar(pages: Page[]) {
  shown = pages;
  localStorage.setItem(KEY, JSON.stringify(pages));
  tell();
}

export function resetBar() {
  localStorage.removeItem(KEY);
  shown = USUAL;
  tell();
}

addEventListener("storage", (event) => {
  if (event.key !== KEY && event.key !== null) return;
  shown = read();
  tell();
});

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useBar() {
  const pages = useSyncExternalStore(subscribe, () => shown);
  return { pages, usual: pages.join() === USUAL.join() };
}
