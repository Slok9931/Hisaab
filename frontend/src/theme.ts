import { drawLogo } from "./components/Logo";
import { DARK_THEMES, LIGHT_THEMES } from "./themeList";

/** What you chose: a theme, or DAILY. */
const CHOICE_KEY = "hisaab:theme";
/** The theme on screen. public/theme.js reads it before the page is drawn. */
const SHOWN_KEY = "hisaab:theme-shown";
const DEFAULT = "hisaab";
export const DAILY = "daily";

const all = [...LIGHT_THEMES, ...DARK_THEMES];
const known = new Set([DEFAULT, "hisaab-light", "hisaab-dark", DAILY, ...all.map((t) => t.id)]);

export function themeChoice() {
  const saved = localStorage.getItem(CHOICE_KEY);
  return saved && known.has(saved) ? saved : DEFAULT;
}

/** A different one each day, going through all of them. */
export function themeOfToday() {
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  return all[(day * 7) % all.length]; // Steps of 7 mix light and dark ones, and still reach each.
}

function apply() {
  const choice = themeChoice();
  const theme = choice === DAILY ? themeOfToday().id : choice;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(SHOWN_KEY, theme);

  const colours = getComputedStyle(document.documentElement);
  const colour = (name: string) => colours.getPropertyValue(`--${name}`).trim();
  // The phone's status bar, and the picture in the browser's tab.
  for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) {
    meta.content = colour("surface");
  }
  const picture = drawLogo(colour("logo-back"), colour("logo-bars"), colour("logo-tick"));
  document.querySelector<HTMLLinkElement>("link[rel=icon]")!.href =
    `data:image/svg+xml,${encodeURIComponent(picture)}`;
}

export function setTheme(choice: string) {
  localStorage.setItem(CHOICE_KEY, choice);
  apply();
}

export function followTheme() {
  apply();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
  // Another day may have started, or another tab may have changed it.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) apply(); });
  addEventListener("storage", (event) => { if (event.key === CHOICE_KEY) apply(); });
}
