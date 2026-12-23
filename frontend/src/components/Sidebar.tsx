import type { User } from "../types";
import { BriefcaseIcon, ChatIcon, LogoutIcon, TasksIcon, WalletIcon } from "./Icons";
import { Logo } from "./Logo";

const UPCOMING = [
  { label: "Expenses", icon: <WalletIcon /> },
  { label: "Jobs", icon: <BriefcaseIcon /> },
  { label: "Tasks", icon: <TasksIcon /> },
];

export function Sidebar({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo size={34} />
        <span>Hisaab</span>
      </div>
      <nav aria-label="Main">
        <span className="nav-item active" aria-current="page"><ChatIcon /> Chat</span>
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
