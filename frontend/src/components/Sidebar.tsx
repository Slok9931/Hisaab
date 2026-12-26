import type { ReactNode } from "react";
import { useBar, type Page } from "../bar";
import type { Route } from "../hooks/useRoute";
import type { User } from "../types";
import {
  BriefcaseIcon, ChatIcon, DashboardIcon, FitnessIcon, LogoutIcon, MoreIcon, NewsIcon, NotebookIcon, OptionsIcon, SettingsIcon, TasksIcon, WalletIcon,
} from "./Icons";
import { Logo } from "./Logo";
import { Popover, usePopover } from "./Popover";

export const PAGES: { page: Page; label: string; short: string; icon: ReactNode }[] = [
  { page: "dashboard", label: "Dashboard", short: "Home", icon: <DashboardIcon /> },
  { page: "chat", label: "Chat", short: "Chat", icon: <ChatIcon /> },
  { page: "tasks", label: "Tasks", short: "Tasks", icon: <TasksIcon /> },
  { page: "expenses", label: "Expenses", short: "Expenses", icon: <WalletIcon /> },
  { page: "news", label: "News", short: "News", icon: <NewsIcon /> },
  { page: "fitness", label: "Fitness", short: "Fitness", icon: <FitnessIcon /> },
  { page: "jobs", label: "Jobs", short: "Jobs", icon: <BriefcaseIcon /> },
  { page: "notes", label: "Notes", short: "Notes", icon: <NotebookIcon /> },
  { page: "settings", label: "Settings", short: "Settings", icon: <SettingsIcon /> },
];

/** A page's icon, with a dot when something new is waiting there. */
function PageIcon({ icon, dot }: { icon: ReactNode; dot?: string }) {
  return (
    <span className="page-icon">
      {icon}
      {dot && <i className="dot" role="status"><span className="sr-only">{dot}</span></i>}
    </span>
  );
}

/** What is waiting, by page, in words for people who can't see the dot. */
export type Waiting = Partial<Record<string, string>>;

/** The bar at the bottom of the screen on phones. */
export function TabBar({ page, waiting }: { page: Route["page"]; waiting: Waiting }) {
  const more = usePopover();
  const { pages } = useBar();
  const others = PAGES.filter((item) => !pages.includes(item.page));
  const current = others.find((item) => item.page === page);
  return (
    <nav className="tab-bar" aria-label="Main">
      {pages.map((name) => PAGES.find((item) => item.page === name)!).map((item) => (
        <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined}>
          <PageIcon icon={item.icon} dot={waiting[item.page]} /> {item.short}
        </a>
      ))}
      <button {...more.trigger} aria-current={current ? "page" : undefined}>
        <PageIcon icon={current?.icon ?? <MoreIcon />} dot={others.map((item) => waiting[item.page]).find(Boolean)} /> {current?.short ?? "More"}
      </button>
      {more.anchor && (
        <Popover anchor={more.anchor} label="More pages" onClose={more.close}>
          <div className="menu-items plain-menu more-pages">
            {others.map((item) => (
              <a key={item.page} href={`#${item.page}`} aria-current={item.page === page ? "page" : undefined} onClick={more.close}><PageIcon icon={item.icon} dot={waiting[item.page]} /> {item.short}</a>
            ))}
            <a className="change-bar" href="#settings/bar" onClick={more.close}><OptionsIcon /> Change this bar</a>
          </div>
        </Popover>
      )}
    </nav>
  );
}

export function Sidebar({ user, page, waiting, onLogout }: {
  user: User;
  page: Route["page"];
  waiting: Waiting;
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
            <PageIcon icon={item.icon} dot={waiting[item.page]} /> {item.label}
          </a>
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
