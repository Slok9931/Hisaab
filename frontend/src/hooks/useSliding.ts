import { useLayoutEffect, useState, type RefObject } from "react";

/** As long as the animation in notes.css. */
const LEAVING_MS = 280;

/**
 * Slides the open note in, and out again when you go back to the list. Not when another note takes
 * its place. What is in it saves when it goes, so it goes at once, and a picture of it slides out.
 *
 * Returns whether it comes in.
 */
export function useSliding(pane: RefObject<HTMLElement | null>, arrives: boolean) {
  const [slides] = useState(arrives);
  useLayoutEffect(() => {
    const el = pane.current!;
    const page = el.parentElement!;
    page.querySelectorAll(":scope > .leaving").forEach((old) => old.remove());
    // React runs this while the note is still on the page.
    return () => {
      if (location.hash.startsWith("#notes/")) return;
      const picture = el.cloneNode(true) as HTMLElement;
      picture.className = `${el.className.replace("arriving", "")} leaving`;
      picture.inert = true;
      picture.ariaHidden = "true";
      picture.style.width = `${el.offsetWidth}px`;
      const title = picture.querySelector("textarea");
      if (title) title.value = el.querySelector("textarea")!.value; // A copy has what was there at first.
      const scrolled = el.querySelector(".note-scroll")?.scrollTop ?? 0;
      page.append(picture);
      picture.querySelector(".note-scroll")?.scrollTo(0, scrolled);
      setTimeout(() => picture.remove(), LEAVING_MS);
    };
  }, [pane]);
  return slides;
}
