import type { ReactNode } from "react";
import type { Route } from "../hooks/useRoute";
import type { User } from "../types";
import {
  BriefcaseIcon, ChatIcon, DashboardIcon, HabitsIcon, LogoutIcon, NewsIcon, NotebookIcon, SettingsIcon, TasksIcon, WalletIcon,
} from "./Icons";
import { Logo } from "./Logo";

const UPCOMING = [
  { label: "Dashboard", icon: <DashboardIcon /> },
  { label: "News", icon: <NewsIcon /> },
  { label: "Habits", icon: <HabitsIcon /> },
  { label: "Notes", icon: <NotebookIcon /> },
];

const PAGES = [
  { page: "chat", label: "Chat", icon: <ChatIcon /> },
  { page: "tasks", label: "Tasks", icon: <TasksIcon /> },
  { page: "expenses", label: "Expenses", icon: <WalletIcon /> },
  { page: "jobs", label: "Jobs", icon: <BriefcaseIcon /> },
  { page: "settings", label: "Settings", icon: <SettingsIcon /> },
];

/** A page's icon, with a dot when something new is waiting there. */
function PageIcon({ icon, dot }: { icon: ReactNode; dot: boolean }) {
  return (
    <span className="page-icon">
      {icon}
      {dot && <i className="dot" role="status"><span className="sr-only">New messages</span></i>}
    </span>
  );
}

/** The bar at the bottom of the screen on phones. */
export function TabBar({ page, unread }: { page: Route["page"]; unread: boolean }) {
  return (
    <nav className="tab-bar" aria-label="Main">
      {PAGES.map((item) => (
        <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined}>
          <PageIcon icon={item.icon} dot={unread && item.page === "chat"} /> {item.label}
        </a>
      ))}
    </nav>
  );
}

export function Sidebar({ user, page, unread, onLogout }: {
  user: User;
  page: Route["page"];
  unread: boolean;
  onLogout: () => void;
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo size={34} />
        <span>Hisaab<small>Not in Qitaab</small></span>
      </div>
      <nav aria-label="Main">
        {PAGES.map((item) => (
          <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined}
            className={item.page === page ? "nav-item active" : "nav-item"}>
            <PageIcon icon={item.icon} dot={unread && item.page === "chat"} /> {item.label}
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
