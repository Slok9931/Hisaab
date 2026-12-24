import { needsInstall, useNotifications } from "../hooks/useNotifications";
import { BellIcon } from "./Icons";

/** The notifications switch in a menu. */
export function NotificationsItem({ onProblem }: { onProblem: (message: string) => void }) {
  const { supported, on, busy, toggle } = useNotifications();
  const press = async () => {
    const problem = await toggle();
    if (problem) onProblem(problem);
  };
  if (needsInstall) {
    return <span>For notifications, add Hisaab to your home screen from the Share menu</span>;
  }
  if (!supported) return null;
  return (
    <button role="switch" aria-checked={on} disabled={busy} onClick={() => void press()}>
      <BellIcon /> Notifications <i className="toggle" aria-hidden="true" />
    </button>
  );
}
