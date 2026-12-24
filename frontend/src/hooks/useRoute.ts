import { useEffect, useState } from "react";

export interface Route {
  page: "chat" | "tasks" | "expenses" | "settings";
  /** The task to open, for example from a reminder. */
  task: string | null;
}

const PAGES = ["tasks", "expenses", "settings"] as const;

/** The address after the #, such as #tasks or #tasks/<id>. */
function read(): Route {
  const [page, task] = location.hash.slice(1).split("/");
  return { page: PAGES.find((p) => p === page) ?? "chat", task: task || null };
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
