import { useState } from "react";
import { DAILY, setTheme, themeChoice, themeOfToday } from "../theme";
import { DARK_THEMES, LIGHT_THEMES, type Theme } from "../themeList";
import { isPhone } from "../device";
import { AutoIcon, CheckIcon, MoonIcon, ShuffleIcon, SunIcon } from "./Icons";
import { Logo } from "./Logo";

const OWN: Theme[] = [
  { id: "hisaab", name: "Automatic" },
  { id: "hisaab-light", name: "Light" },
  { id: "hisaab-dark", name: "Dark" },
];
const GROUPS = [
  { title: "Hisaab", icon: <AutoIcon />, themes: OWN },
  { title: "Light", icon: <SunIcon />, themes: LIGHT_THEMES },
  { title: "Dark", icon: <MoonIcon />, themes: DARK_THEMES },
];

/** Phones keep an app's icon until you agree to another one. */
function iconHint(daily: boolean) {
  const apple = /iPhone|iPad/.test(navigator.userAgent);
  const installed = matchMedia("(display-mode: standalone)").matches;
  if (daily) return "The icon on your home screen stays the same with a new theme every day.";
  if (!installed) return "Add Hisaab to your home screen, and its icon gets the colours of the theme you chose.";
  return apple ? "To give the icon on your home screen these colours too, remove Hisaab from there and add it again."
    : "The icon on your home screen can follow too. When Chrome has it ready, choose “Review app update” in its ⋮ menu. It can take a day or two.";
}

/** Each choice is drawn in its own colours. */
export function ThemePicker() {
  const [choice, setChoice] = useState(themeChoice);
  const choose = (id: string) => { setTheme(id); setChoice(id); };
  const daily = choice === DAILY;

  return (
    <>
      <button className="daily" role="switch" aria-checked={daily} onClick={() => choose(daily ? themeOfToday().id : DAILY)}>
        <span className="property-icon"><ShuffleIcon /></span>
        <span><strong>A new theme every day</strong><small>{daily ? `Today it's ${themeOfToday().name}` : "Hisaab picks one for you"}</small></span>
        <i className="toggle" aria-hidden="true" />
      </button>
      {isPhone() && <p className="icon-hint">{iconHint(daily)}</p>}
      <div role="radiogroup" aria-label="Theme">
        {GROUPS.map(({ title, icon, themes }) => (
          <div key={title}>
            <h3>{icon}{title}</h3>
            <div className="themes">
              {themes.map(({ id, name }) => (
                <button key={id} role="radio" aria-checked={id === choice} aria-label={`${title}: ${name}`} onClick={() => choose(id)}>
                  <span className="theme-sample" data-theme={id} aria-hidden="true">
                    <Logo size={26} />
                    <i /><i /><b />
                  </span>
                  <span className="theme-name">{name}{id === choice && <CheckIcon />}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
