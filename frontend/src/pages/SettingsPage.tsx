import { useState } from "react";
import {
  BellIcon, CloseIcon, CodeIcon, ForwardIcon, InfoIcon, LogoutIcon, NotebookIcon, PaletteIcon, PersonIcon, ShieldIcon,
} from "../components/Icons";
import { NotificationsItem } from "../components/NotificationsItem";
import { ReviewSettings } from "../components/ReviewSettings";
import { SoundsItem } from "../components/SoundsItem";
import { ThemePicker } from "../components/ThemePicker";
import { Banner } from "../components/ui/Banner";
import type { User } from "../types";

export function SettingsPage({ user, connect, onLogout }: {
  user: User;
  /** Whether Telegram isn't connected yet. */
  connect: boolean;
  onLogout: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <main className="settings">
      <header className="tasks-header"><h1>Settings</h1></header>
      {problem && (
        <Banner action={{ label: "Dismiss", icon: <CloseIcon />, run: () => setProblem(null) }}>{problem}</Banner>
      )}
      <div className="tasks-scroll">
        <div className="settings-inner">
          <div className="settings-account">
            <h2><PersonIcon /> Account</h2>
            <section className="settings-card profile">
              {user.picture
                ? <img className="avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
                : <span className="avatar">{user.name[0]}</span>}
              <div className="account-text"><strong>{user.name}</strong><span>{user.email}</span></div>
              <button className="pill" onClick={onLogout}><LogoutIcon /> Sign out</button>
            </section>
          </div>

          <div className="settings-look">
            <h2><PaletteIcon /> Theme</h2>
            <section className="settings-card"><ThemePicker /></section>
          </div>

          <div>
            <h2><BellIcon /> Alerts</h2>
            <section className="settings-card menu-items plain-menu">
              <NotificationsItem onProblem={setProblem} />
              <SoundsItem />
            </section>

            <h2><NotebookIcon /> Week in review</h2>
            <section className="settings-card menu-items plain-menu"><ReviewSettings connect={connect} /></section>

            <h2><InfoIcon /> About</h2>
            <section className="settings-card menu-items plain-menu">
              <a href="/privacy.html"><ShieldIcon /> Privacy <ForwardIcon /></a>
              <a href="https://github.com/Slok9931/Hisaab" target="_blank" rel="noreferrer noopener"><CodeIcon /> Source code <ForwardIcon /></a>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
