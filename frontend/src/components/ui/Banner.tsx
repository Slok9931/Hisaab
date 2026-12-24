import type { ReactNode } from "react";
import { InfoIcon, WarningIcon } from "../Icons";

/** A line across the top of a page about something that happened. */
export function Banner({ error, children, action }: {
  error?: boolean;
  children: ReactNode;
  action?: { label: string; icon: ReactNode; run: () => void };
}) {
  return (
    <div className={error ? "banner error" : "banner"} role={error ? "alert" : "status"}>
      {error ? <WarningIcon /> : <InfoIcon />}
      <span>{children}</span>
      {action && <button onClick={action.run} aria-label={action.label} title={action.label}>{action.icon}</button>}
    </div>
  );
}
