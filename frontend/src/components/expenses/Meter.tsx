import { money } from "../../expenses";
import { CheckIcon, WarningIcon } from "../Icons";

const NEARLY = 0.8;
export const stateOf = (spent: number, budget: number) => (spent > budget ? "over" : spent >= budget * NEARLY ? "nearly" : "fine");

/** How much of a budget is used. */
export function Meter({ spent, budget, currency, daysLeft }: {
  spent: number;
  budget: number;
  currency: string;
  /** With today. 0 for a month that has ended. */
  daysLeft: number;
}) {
  const state = stateOf(spent, budget);
  const left = budget - spent;
  return (
    <div className={`meter ${state}`}>
      <p>
        <strong>{money(Math.abs(left), currency)}</strong> {left < 0 ? "over" : "left"}
        <small>{money(spent, currency)} of {money(budget, currency)}</small>
      </p>
      <div className="meter-bar" role="meter" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(Math.round((spent / budget) * 100), 100)}>
        <i style={{ width: `${Math.min((spent / budget) * 100, 100)}%` }} />
      </div>
      {left < 0 ? <small className="state"><WarningIcon /> Over the budget</small>
        : state === "nearly" ? <small className="state"><WarningIcon /> {Math.round((spent / budget) * 100)}% used{daysLeft ? `, ${money(Math.floor(left / daysLeft / 100) * 100, currency)} a day left` : ""}</small>
        : daysLeft > 0 ? <small className="state"><CheckIcon /> You can spend {money(Math.floor(left / daysLeft / 100) * 100, currency)} a day</small>
        : <small className="state"><CheckIcon /> Within the budget</small>}
    </div>
  );
}
