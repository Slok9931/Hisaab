import { useMemo } from "react";
import { Logo } from "./components/Logo";
import { Sidebar, TabBar } from "./components/Sidebar";
import { BotContext } from "./hooks/useBot";
import { NotificationsContext, useNotificationSwitch } from "./hooks/useNotifications";
import { useUnseenNews } from "./hooks/useNews";
import { useRoute } from "./hooks/useRoute";
import { useSession } from "./hooks/useSession";
import { useTelegram } from "./hooks/useTelegram";
import { useUnread } from "./hooks/useUnread";
import { ChatPage } from "./pages/ChatPage";
import { ConnectPage } from "./pages/ConnectPage";
import { ExpensesPage } from "./pages/ExpensesPage";
import { JobsPage } from "./pages/JobsPage";
import { LoginPage } from "./pages/LoginPage";
import { NewsPage } from "./pages/NewsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TasksPage } from "./pages/TasksPage";
import type { User } from "./types";

function Splash({ problem, onRetry }: { problem?: string | null; onRetry: () => void }) {
  return (
    <div className="splash">
      <Logo size={72} />
      <p>{problem ?? "Opening Hisaab…"}</p>
      {problem && <button onClick={onRetry}>Try again</button>}
    </div>
  );
}

function Home({ user, onSignedOut, onLogout }: {
  user: User;
  onSignedOut: () => void;
  onLogout: () => void;
}) {
  const telegram = useTelegram(onSignedOut);
  const { status, message } = telegram;

  const username = status?.bot_username ?? "";
  const name = status?.bot_name ?? username;
  const bot = useMemo(() => ({ username, name }), [username, name]);

  const notifications = useNotificationSwitch();
  const { page, id } = useRoute();
  const connected = status?.step === "ready" && !!username;
  const unread = useUnread(connected && page !== "chat", telegram.accessLost);
  const unseenNews = useUnseenNews(page !== "news");
  const waiting = { chat: unread ? "New messages" : undefined, news: unseenNews ? "New stories" : undefined };

  if (page === "chat") {
    if (!status) return <Splash problem={message} onRetry={telegram.load} />;
    if (status.step !== "ready" || !status.bot_username) {
      return (
        <ConnectPage
          user={user}
          status={status}
          message={message}
          run={telegram.run}
          onDisconnect={telegram.disconnect}
          onLogout={onLogout}
        />
      );
    }
  }

  return (
    <NotificationsContext value={notifications}>
      <BotContext value={bot}>
        <div className="shell">
          <Sidebar user={user} page={page} waiting={waiting} onLogout={onLogout} />
          {page === "settings" ? (
            <SettingsPage user={user} onLogout={onLogout} />
          ) : page === "expenses" ? (
            <ExpensesPage onSignedOut={onSignedOut} />
          ) : page === "jobs" ? (
            <JobsPage openId={id} onSignedOut={onSignedOut} />
          ) : page === "news" ? (
            <NewsPage openId={id} onSignedOut={onSignedOut} />
          ) : page === "tasks" ? (
            <TasksPage openId={id} onSignedOut={onSignedOut} onLogout={onLogout} />
          ) : (
            <ChatPage
              key={bot.username}
              onAccessLost={telegram.accessLost}
              onChangeBot={telegram.changeBot}
              onDisconnect={telegram.disconnect}
              onLogout={onLogout}
            />
          )}
          <TabBar page={page} waiting={waiting} />
        </div>
      </BotContext>
    </NotificationsContext>
  );
}

export function App() {
  const { session, retry, expire, logout } = useSession();

  switch (session.status) {
    case "loading":
      return <Splash onRetry={retry} />;
    case "offline":
      return <Splash problem="Can't reach the server." onRetry={retry} />;
    case "signedOut":
      return <LoginPage />;
    case "signedIn":
      return <Home key={session.user.id} user={session.user} onSignedOut={expire} onLogout={logout} />;
  }
}
