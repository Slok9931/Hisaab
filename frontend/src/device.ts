/** The same width at which the styles switch to the phone layout. */
export const isPhone = () => matchMedia("(max-width: 820px)").matches;
export const isTouch = () => matchMedia("(pointer: coarse)").matches;

/** Keeps the page exactly as tall as the space above the on-screen keyboard. */
export function followKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  let tallest = 0;
  let width = 0;
  const fit = () => {
    if (view.scale > 1.01) return; // Zoomed in, not a keyboard.
    document.documentElement.style.setProperty("--app-height", `${view.height}px`);
    if (view.width !== width) tallest = 0; // The phone was turned.
    width = view.width;
    tallest = Math.max(tallest, view.height);
    document.documentElement.toggleAttribute("data-keyboard", isTouch() && tallest - view.height > 140);
    window.scrollTo(0, 0); // iPhones push the page up to show the focused field.
  };
  view.addEventListener("resize", fit);
  fit();
}
