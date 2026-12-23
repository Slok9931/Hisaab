import { Logo } from "./components/Logo";
import { Sidebar } from "./components/Sidebar";
import { useSession } from "./hooks/useSession";
import { ChatPage } from "./pages/ChatPage";
import { LoginPage } from "./pages/LoginPage";

export function App() {
  const { session, retry, expire, logout } = useSession();

  if (session.status === "loading" || session.status === "offline") {
    return (
      <div className="splash">
        <Logo size={72} />
        {session.status === "offline" ? (
          <>
            <p>Can't reach the server.</p>
            <button onClick={retry}>Try again</button>
          </>
        ) : (
          <p>Opening Hisaab…</p>
        )}
      </div>
    );
  }
  if (session.status === "signedOut") return <LoginPage />;

  return (
    <div className="shell">
      <Sidebar user={session.user} onLogout={logout} />
      <ChatPage onUnauthorized={expire} onLogout={logout} />
    </div>
  );
}
