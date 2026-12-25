import { useEffect, useState } from "react";

export interface Route {
  page: "dashboard" | "chat" | "tasks" | "expenses" | "fitness" | "jobs" | "news" | "notes" | "settings";
  /** The task, application, story or note to open, for example from a reminder, or the part of the page. */
  id: string | null;
}

const PAGES = ["dashboard", "chat", "tasks", "expenses", "fitness", "jobs", "news", "notes", "settings"] as const;

/** The address after the #, such as #tasks or #tasks/<id>. */
function read(): Route {
  const [page, id] = location.hash.slice(1).split("/");
  return { page: PAGES.find((p) => p === page) ?? "dashboard", id: id || null };
}

export function useRoute() {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const changed = () => setRoute(read());
    // A pressed notification asks the open page to go somewhere.
    const asked = (event: MessageEvent) => {
      if (typeof event.data?.open === "string") location.hash = event.data.open.split("#")[1] ?? "";
    };
    addEventListener("hashchange", changed);
    navigator.serviceWorker?.addEventListener("message", asked);
    navigator.serviceWorker?.startMessages();
    return () => {
      removeEventListener("hashchange", changed);
      navigator.serviceWorker?.removeEventListener("message", asked);
    };
  }, []);
  return route;
}
