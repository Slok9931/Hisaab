import { Composer } from "../components/Composer";
import { LogoutIcon } from "../components/Icons";
import { Logo } from "../components/Logo";
import { MessageList } from "../components/MessageList";
import { useChat } from "../hooks/useChat";

export function ChatPage({ onUnauthorized, onLogout }: {
  onUnauthorized: () => void;
  onLogout: () => void;
}) {
  const chat = useChat(onUnauthorized);

  return (
    <main className="chat">
      <header className="chat-header">
        <span className="bot-avatar" aria-hidden="true">I</span>
        <div>
          <h1>Instinct</h1>
          <p className={chat.error ? "status down" : "status"}>
            {chat.loading ? "Connecting…" : chat.error ? "Connection problem" : "Connected via Telegram"}
          </p>
        </div>
        <div className="mobile-only">
          <Logo size={28} />
          <button className="icon-button" onClick={onLogout} aria-label="Sign out">
            <LogoutIcon />
          </button>
        </div>
      </header>
      {chat.error && <div className="banner error" role="alert">{chat.error}</div>}
      {chat.notice && (
        <div className="banner" role="status">
          {chat.notice}
          <button onClick={chat.dismissNotice}>Dismiss</button>
        </div>
      )}
      <MessageList
        messages={chat.messages}
        pending={chat.pending}
        loading={chat.loading}
        hasMore={chat.hasMore}
        onLoadOlder={chat.loadOlder}
        onSend={chat.send}
        onRetry={chat.retry}
        onDiscard={chat.discard}
        onPress={chat.press}
      />
      <Composer onSend={chat.send} />
    </main>
  );
}
