import { useCallback, useMemo } from "react";
import type { ApiError } from "./api";
import { Logo } from "./components/Logo";
import { Sidebar } from "./components/Sidebar";
import { BotContext } from "./hooks/useBot";
import { useSession } from "./hooks/useSession";
import { useTelegram } from "./hooks/useTelegram";
import { ChatPage } from "./pages/ChatPage";
import { ConnectPage } from "./pages/ConnectPage";
import { LoginPage } from "./pages/LoginPage";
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
  const { status, message, reconnect } = telegram;
  const accessLost = useCallback(
    (cause: ApiError) => (cause.status === 401 ? onSignedOut() : reconnect(cause.message)),
    [onSignedOut, reconnect],
  );

  const username = status?.bot_username ?? "";
  const name = status?.bot_name ?? username;
  const bot = useMemo(() => ({ username, name }), [username, name]);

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

  return (
    <BotContext value={bot}>
      <div className="shell">
        <Sidebar user={user} onLogout={onLogout} />
        <ChatPage
          key={bot.username}
          onAccessLost={accessLost}
          onChangeBot={telegram.changeBot}
          onDisconnect={telegram.disconnect}
          onLogout={onLogout}
        />
      </div>
    </BotContext>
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
