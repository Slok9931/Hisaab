import { useEffect } from "react";

/**
 * Runs `refresh` now, every `ms`, on coming back to the app, and when the service worker sends
 * `message`. Not in the background.
 */
export function useRefresh(refresh: (told: boolean) => void, ms: number, message?: string) {
  useEffect(() => {
    const again = () => { if (!document.hidden) refresh(false); };
    const told = (event: MessageEvent) => { if (message && event.data?.[message]) refresh(true); };
    again();
    const timer = setInterval(again, ms);
    document.addEventListener("visibilitychange", again);
    navigator.serviceWorker?.addEventListener("message", told);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
      navigator.serviceWorker?.removeEventListener("message", told);
    };
  }, [refresh, ms, message]);
}
