import { useEffect, useRef, useState } from "react";
import { ApiSettings } from "../components/ApiSettings";
import { BarSettings } from "../components/BarSettings";
import {
  BellIcon, CloseIcon, CodeIcon, ForwardIcon, InfoIcon, LogoutIcon, NotebookIcon, OptionsIcon, PaletteIcon, PersonIcon, ShieldIcon, TrashIcon,
} from "../components/Icons";
import { NotificationsItem } from "../components/NotificationsItem";
import { ReviewSettings } from "../components/ReviewSettings";
import { SoundsItem } from "../components/SoundsItem";
import { ThemePicker } from "../components/ThemePicker";
import { Banner } from "../components/ui/Banner";
import { useConfirm } from "../components/ui/Confirm";
import { useDeleteAccount } from "../hooks/useDeleteAccount";
import type { User } from "../types";

export function SettingsPage({ user, part, connect, onLogout }: {
  user: User;
  /** "bar" goes straight to the choice of pages for the bottom bar. */
  part: string | null;
  /** Whether Telegram isn't connected yet. */
  connect: boolean;
  onLogout: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (part !== "bar") return;
    bar.current?.scrollIntoView({ block: "start" });
    location.replace("#settings"); // So that asking again goes there again.
  }, [part]);
  const confirm = useConfirm();
  const { deleting, deleteAccount } = useDeleteAccount(setProblem);
  const askToDelete = async () => {
    const sure = await confirm({
      title: "Delete your account?",
      text: "All your tasks, habits, expenses, workouts, food, applications, news and notes will be gone for good. Telegram is disconnected too, but your messages there stay.",
      action: "Delete all",
      typed: "delete",
    });
    if (sure) void deleteAccount();
  };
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
            <div className="bar-settings" ref={bar}>
              <h2><OptionsIcon /> Bottom bar</h2>
              <section className="settings-card"><BarSettings /></section>
            </div>

            <h2><BellIcon /> Alerts</h2>
            <section className="settings-card menu-items plain-menu">
              <NotificationsItem onProblem={setProblem} />
              <SoundsItem />
            </section>

            <h2><NotebookIcon /> Week in review</h2>
            <section className="settings-card menu-items plain-menu"><ReviewSettings connect={connect} /></section>

            <h2><CodeIcon /> API access</h2>
            <section className="settings-card menu-items plain-menu"><ApiSettings onProblem={setProblem} /></section>

            <h2><InfoIcon /> About</h2>
            <section className="settings-card menu-items plain-menu">
              <a href="/privacy.html"><ShieldIcon /> Privacy <ForwardIcon /></a>
              <a href="https://github.com/Slok9931/Hisaab" target="_blank" rel="noreferrer noopener"><CodeIcon /> Source code <ForwardIcon /></a>
            </section>

            <h2><TrashIcon /> Delete account</h2>
            <section className="settings-card menu-items plain-menu">
              <button className="danger" disabled={deleting} onClick={() => void askToDelete()}><TrashIcon /> {deleting ? "Deleting everything…" : "Delete my account and data"}</button>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
