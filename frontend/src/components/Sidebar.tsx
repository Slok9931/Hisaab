import type { Route } from "../hooks/useRoute";
import type { User } from "../types";
import { BriefcaseIcon, ChatIcon, LogoutIcon, SettingsIcon, TasksIcon, WalletIcon } from "./Icons";
import { Logo } from "./Logo";

const UPCOMING = [
  { label: "Expenses", icon: <WalletIcon /> },
  { label: "Jobs", icon: <BriefcaseIcon /> },
];

const PAGES = [
  { page: "chat", label: "Chat", icon: <ChatIcon /> },
  { page: "tasks", label: "Tasks", icon: <TasksIcon /> },
  { page: "settings", label: "Settings", icon: <SettingsIcon /> },
];

/** The bar at the bottom of the screen on phones. */
export function TabBar({ page }: { page: Route["page"] }) {
  return (
    <nav className="tab-bar" aria-label="Main">
      {PAGES.map((item) => (
        <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined}>
          {item.icon} {item.label}
        </a>
      ))}
    </nav>
  );
}

export function Sidebar({ user, page, onLogout }: { user: User; page: Route["page"]; onLogout: () => void }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo size={34} />
        <span>Hisaab</span>
      </div>
      <nav aria-label="Main">
        {PAGES.map((item) => (
          <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined}
            className={item.page === page ? "nav-item active" : "nav-item"}>
            {item.icon} {item.label}
          </a>
        ))}
        <h2>Coming soon</h2>
        {UPCOMING.map((item) => (
          <span key={item.label} className="nav-item upcoming">{item.icon} {item.label}</span>
        ))}
      </nav>
      <div className="account">
        {user.picture ? (
          <img className="avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="avatar">{user.name[0]}</span>
        )}
        <div className="account-text">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </div>
        <button className="icon-button" onClick={onLogout} aria-label="Sign out" title="Sign out">
          <LogoutIcon />
        </button>
      </div>
    </aside>
  );
}
