import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

const SLOP_PX = 6;
const CLOSE_PX = 90;
/** A quick, short pull also closes it. */
const FLICK_PX = 30;
const FLICK_MS = 300;
const SLIDE_MS = 200;

/** Lets you drag a sheet down to close it. Returns a function that closes it with the same slide. */
export function useDragDown(dialog: RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  const closing = useRef(false);

  const slideAway = useCallback(() => {
    const sheet = dialog.current;
    if (!sheet || closing.current) return;
    closing.current = true;
    sheet.style.transition = `transform ${SLIDE_MS}ms ease-in`;
    sheet.style.transform = "translateY(100%)";
    sheet.classList.add("closing");
    setTimeout(() => latest.current(), SLIDE_MS);
  }, [dialog]);

  useLayoutEffect(() => {
    const sheet = dialog.current!;
    let from: { x: number; y: number; at: number } | null = null;
    let dragging = false;
    let down = 0;

    /** A list that is scrolled down should scroll back up first. */
    const scrolled = (target: EventTarget | null) => {
      if ((target as Element).closest("[data-no-drag]")) return true;
      for (let el = target as Element | null; el; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
        if (el === sheet) break;
      }
      return false;
    };
    const start = (event: TouchEvent) => {
      const finger = event.touches[0];
      dragging = false;
      from = event.touches.length > 1 || closing.current || scrolled(event.target)
        ? null : { x: finger.clientX, y: finger.clientY, at: event.timeStamp };
    };
    const move = (event: TouchEvent) => {
      if (!from) return;
      const finger = event.touches[0];
      down = finger.clientY - from.y;
      if (!dragging) {
        const across = Math.abs(finger.clientX - from.x);
        if (Math.max(Math.abs(down), across) < SLOP_PX) return;
        if (down < across) { from = null; return; }
        dragging = true;
        sheet.style.animation = "none";
        sheet.style.transition = "none";
      }
      event.preventDefault(); // Otherwise the browser takes over to scroll.
      sheet.style.transform = `translateY(${Math.max(0, down - SLOP_PX)}px)`;
    };
    const end = (event: TouchEvent) => {
      if (!from || !dragging) return;
      event.preventDefault(); // Don't also press the button under the finger.
      const flicked = down > FLICK_PX && event.timeStamp - from.at < FLICK_MS;
      from = null;
      dragging = false;
      if (event.type === "touchend" && (down > CLOSE_PX || flicked)) return slideAway();
      sheet.style.transition = `transform ${SLIDE_MS}ms ease-out`;
      sheet.style.transform = "";
    };

    // React listens passively, which wouldn't allow stopping the browser's own scrolling.
    sheet.addEventListener("touchstart", start, { passive: true });
    sheet.addEventListener("touchmove", move, { passive: false });
    sheet.addEventListener("touchend", end);
    sheet.addEventListener("touchcancel", end);
    return () => {
      sheet.removeEventListener("touchstart", start);
      sheet.removeEventListener("touchmove", move);
      sheet.removeEventListener("touchend", end);
      sheet.removeEventListener("touchcancel", end);
    };
  }, [dialog, slideAway]);

  return slideAway;
}
