import { useRef, type TouchEvent } from "react";
import { playTap } from "../sounds";

const HOLD_MS = 420;
const SLOP_PX = 10;
const REPLY_PX = 56;
const MAX_PULL_PX = 76;
/** Phones use a swipe from the very edge to go back. */
const EDGE_PX = 24;

/** Touch controls for a message: hold for its menu, swipe right to reply. */
export function useMessageGestures(onHold: () => void, onReply: () => void) {
  const touch = useRef<{ x: number; y: number; mode: "wait" | "swipe" | "held" | "ignore"; pull: number } | null>(null);
  const timer = useRef(0);

  const pullTo = (row: HTMLElement, pull: number) => {
    row.classList.toggle("swiping", pull > 0);
    row.style.setProperty("--pull", `${pull}px`);
    row.style.setProperty("--pulled", String(Math.min(pull / REPLY_PX, 1)));
  };

  const finish = (event: TouchEvent<HTMLElement>, cancelled: boolean) => {
    clearTimeout(timer.current);
    const now = touch.current;
    touch.current = null;
    pullTo(event.currentTarget, 0);
    if (!now || now.mode === "wait" || now.mode === "ignore") return;
    if (event.cancelable) event.preventDefault(); // Don't also open the link or photo underneath.
    if (now.mode === "swipe" && now.pull >= REPLY_PX && !cancelled) {
      playTap();
      onReply();
    }
  };

  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      clearTimeout(timer.current);
      touch.current = null;
      const finger = event.touches[0];
      if (event.touches.length > 1 || (event.target as Element).closest("input, video")) return;
      touch.current = { x: finger.clientX, y: finger.clientY, mode: "wait", pull: 0 };
      timer.current = window.setTimeout(() => {
        if (touch.current?.mode !== "wait") return;
        touch.current.mode = "held";
        navigator.vibrate?.(12);
        playTap();
        onHold();
      }, HOLD_MS);
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const now = touch.current;
      if (!now || now.mode === "held" || now.mode === "ignore") return;
      const dx = event.touches[0].clientX - now.x;
      const dy = event.touches[0].clientY - now.y;
      if (now.mode === "wait") {
        if (Math.hypot(dx, dy) < SLOP_PX) return;
        clearTimeout(timer.current);
        now.mode = dx > Math.abs(dy) * 1.5 && now.x > EDGE_PX ? "swipe" : "ignore";
        if (now.mode === "ignore") return;
      }
      const pull = Math.max(0, Math.min(dx - SLOP_PX, MAX_PULL_PX));
      if (pull >= REPLY_PX && now.pull < REPLY_PX) navigator.vibrate?.(8);
      now.pull = pull;
      pullTo(event.currentTarget, pull);
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => finish(event, false),
    onTouchCancel: (event: TouchEvent<HTMLElement>) => finish(event, true),
    onContextMenu: (event: { preventDefault: () => void }) => touch.current && event.preventDefault(),
  };
}
