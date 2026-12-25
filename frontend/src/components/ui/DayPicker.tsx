import type { KeyboardEvent } from "react";
import { useMonth } from "../../hooks/useMonth";
import { dayName, toDate, today } from "../../tasks";
import { BackIcon, ForwardIcon } from "../Icons";

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** A small month to choose a day from. */
export function DayPicker({ value, min = "", max = "9999", opensAt = min || today(), onPick }: {
  value: string | null;
  /** Earlier days can't be chosen. */
  min?: string;
  /** Nor later ones. */
  max?: string;
  /** The month of this day is shown while none is chosen. */
  opensAt?: string;
  onPick: (day: string) => void;
}) {
  const month = useMonth(value ?? opensAt);
  const now = today();

  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = STEPS[event.key];
    if (!step) return;
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const next = buttons[buttons.indexOf(event.target as HTMLButtonElement) + step];
    if (next) { event.preventDefault(); next.focus(); }
  };

  return (
    <div className="day-picker">
      <header>
        <button type="button" className="icon-button" onClick={() => month.turn(-1)} aria-label="Previous month"><BackIcon /></button>
        <strong aria-live="polite">{month.title}</strong>
        <button type="button" className="icon-button" onClick={() => month.turn(1)} aria-label="Next month"><ForwardIcon /></button>
      </header>
      <div onKeyDown={move}>
        {month.weekdays.map((name) => <small key={name} aria-hidden="true">{name.slice(0, 2)}</small>)}
        {month.days.map((day) => (
          <button key={day} type="button" disabled={day < min || day > max} aria-pressed={day === value} aria-label={dayName(day)} onClick={() => onPick(day)}
            className={[!month.contains(day) && "outside", day === now && "now"].filter(Boolean).join(" ")}>
            {toDate(day).getDate()}
          </button>
        ))}
      </div>
    </div>
  );
}
