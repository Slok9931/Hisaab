import type { User } from "../types";
import { BriefcaseIcon, ChatIcon, LogoutIcon, TasksIcon, WalletIcon } from "./Icons";
import { Logo } from "./Logo";

const UPCOMING = [
  { label: "Jobs", icon: <BriefcaseIcon /> },
  { label: "Expenses", icon: <WalletIcon /> },
  { label: "Tasks", icon: <TasksIcon /> },
];

export function Sidebar({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo size={36} />
        <span>Hisaab</span>
      </div>
      <nav aria-label="Main">
        <a className="nav-item active" href="/" aria-current="page">
          <ChatIcon /> Chat
        </a>
        {UPCOMING.map((item) => (
          <span key={item.label} className="nav-item disabled">
            {item.icon} {item.label} <small>Soon</small>
          </span>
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
