import { useCallback, useMemo, useState, type DragEvent } from "react";
import { MAX_FILE_MB } from "../api";
import { BotAvatar } from "../components/BotAvatar";
import { Composer } from "../components/Composer";
import { LogoutIcon, SearchIcon } from "../components/Icons";
import { Lightbox } from "../components/Lightbox";
import { Logo } from "../components/Logo";
import { MessageList } from "../components/MessageList";
import { SearchPanel } from "../components/SearchPanel";
import { useChat } from "../hooks/useChat";
import type { Message, MessageActions, SendMode } from "../types";

const MAX_FILES = 10;

export function ChatPage({ onUnauthorized, onLogout }: {
  onUnauthorized: () => void;
  onLogout: () => void;
}) {
  const chat = useChat(onUnauthorized);
  const { send, edit, remove, react, press, loadUntil, setNotice, live } = chat;
  const [files, setFiles] = useState<File[]>([]);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [searching, setSearching] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [target, setTarget] = useState<{ id: number } | null>(null);

  const cancel = useCallback(() => { setReplyTo(null); setEditing(null); }, []);
  const jumpTo = useCallback(
    async (id: number) => { if (await loadUntil(id)) setTarget({ id }); },
    [loadUntil],
  );

  const actions = useMemo<MessageActions>(() => ({
    press,
    react: (message, emoji) => void react(message, emoji),
    reply: (message) => { setEditing(null); setReplyTo(message); },
    edit: (message) => { setReplyTo(null); setEditing(message); },
    remove: (message) => {
      if (!confirm("Delete this message for both you and Instinct? This can't be undone.")) return;
      cancel();
      void remove(message.id);
    },
    send: (text) => send(text),
    jumpTo: (id) => void jumpTo(id),
    openPhoto: setPhoto,
  }), [press, react, remove, send, jumpTo, cancel]);

  const addFiles = (added: File[]) => {
    const fits = added.filter((f) => f.size > 0 && f.size <= MAX_FILE_MB * 1024 ** 2);
    const next = [...files, ...fits];
    if (fits.length < added.length) setNotice(`Files must not be empty or over ${MAX_FILE_MB} MB`);
    else if (next.length > MAX_FILES) setNotice(`You can send ${MAX_FILES} files at a time`);
    setEditing(null);
    setFiles(next.slice(0, MAX_FILES));
  };

  const submit = useCallback((text: string, sending: File[], mode: SendMode) => {
    send(text, replyTo?.id ?? null, sending, mode);
    setReplyTo(null);
    if (mode !== "voice") setFiles([]);
  }, [send, replyTo]);

  const editLast = () => {
    const last = chat.messages.findLast((m) => m.outgoing);
    if (last?.text && !last.forwarded) actions.edit(last);
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  const status = chat.loading ? "Connecting…"
    : chat.error ? "Connection problem"
    : live.typing ? "Typing…"
    : "Connected via Telegram";

  return (
    <main
      className="chat"
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDragging(false);
        addFiles([...e.dataTransfer.files]);
      }}
    >
      <header className="chat-header">
        <BotAvatar />
        <div>
          <h1>Instinct</h1>
          <p className={chat.error ? "status down" : "status"}>{status}</p>
        </div>
        <div className="header-tools">
          <button className="icon-button" onClick={() => setSearching(!searching)} aria-expanded={searching} aria-label="Search messages" title="Search messages">
            <SearchIcon />
          </button>
          <div className="mobile-only">
            <Logo size={28} />
            <button className="icon-button" onClick={onLogout} aria-label="Sign out"><LogoutIcon /></button>
          </div>
        </div>
      </header>
      {searching && (
        <SearchPanel onClose={() => setSearching(false)} onOpen={(id) => { setSearching(false); void jumpTo(id); }} />
      )}
      {chat.error && <div className="banner error" role="alert">{chat.error}</div>}
      {chat.notice && (
        <div className="banner" role="status">
          {chat.notice}
          <button onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}
      <MessageList
        messages={chat.messages}
        pending={chat.pending}
        loading={chat.loading}
        hasMore={chat.hasMore}
        typing={live.typing}
        draft={live.draft}
        readUpTo={live.read_up_to}
        reactions={chat.info.reactions}
        actions={actions}
        target={target}
        onLoadOlder={chat.loadOlder}
        onRetry={chat.retry}
        onDiscard={chat.discard}
      />
      <Composer
        commands={chat.info.commands}
        files={files}
        replyTo={replyTo}
        editing={editing}
        onAddFiles={addFiles}
        onRemoveFile={(file) => setFiles(files.filter((f) => f !== file))}
        onSend={submit}
        onEdit={edit}
        onEditLast={editLast}
        onCancel={cancel}
        onError={setNotice}
      />
      {dragging && <div className="drop-zone">Drop files to attach them</div>}
      {photo !== null && (
        <Lightbox
          photos={chat.messages.filter((m) => m.media?.kind === "photo")}
          openId={photo}
          onOpen={setPhoto}
          onClose={() => setPhoto(null)}
        />
      )}
    </main>
  );
}
