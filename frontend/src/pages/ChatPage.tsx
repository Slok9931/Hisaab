import { useCallback, useMemo, useState, type DragEvent } from "react";
import { MAX_FILE_MB, type ApiError } from "../api";
import { BotAvatar } from "../components/BotAvatar";
import { Composer } from "../components/Composer";
import {
  CloseIcon, LogoutIcon, MoreIcon, SearchIcon, UnlinkIcon, UploadIcon,
} from "../components/Icons";
import { Lightbox } from "../components/Lightbox";
import { MessageList } from "../components/MessageList";
import { NotificationsItem } from "../components/NotificationsItem";
import { Popover, usePopover } from "../components/Popover";
import { SearchPanel } from "../components/SearchPanel";
import { SoundsItem } from "../components/SoundsItem";
import { Banner } from "../components/ui/Banner";
import { useConfirm } from "../components/ui/Confirm";
import { useAlerts } from "../hooks/useAlerts";
import { useBot } from "../hooks/useBot";
import { useChat } from "../hooks/useChat";
import { useSounds } from "../hooks/useSounds";
import { withoutNews } from "../news";
import { withoutSetup } from "../topics";
import type { Message, MessageActions, SendMode } from "../types";

const MAX_FILES = 10;
const NONE: Message[] = [];

export function ChatPage({ onAccessLost, onDisconnect, onLogout }: {
  onAccessLost: (cause: ApiError) => void;
  onDisconnect: () => Promise<void>;
  onLogout: () => void;
}) {
  const bot = useBot();
  const settings = usePopover();
  const chat = useChat(onAccessLost);
  const { send, edit, remove, react, press, loadUntil, setNotice, live } = chat;
  const messages = useMemo(() => withoutNews(withoutSetup(chat.messages)), [chat.messages]);
  // What was kept from before isn't what is new now.
  const fresh = chat.fresh ? chat.messages : NONE;
  useAlerts(fresh, bot);
  useSounds(fresh);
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

  const confirm = useConfirm();
  const actions = useMemo<MessageActions>(() => ({
    press,
    react: (message, emoji) => void react(message, emoji),
    reply: (message) => { setEditing(null); setReplyTo(message); },
    edit: (message) => { setReplyTo(null); setEditing(message); },
    remove: async (message) => {
      const text = `It will be deleted for both you and ${bot.name}.`;
      if (!(await confirm({ title: "Delete this message?", text, action: "Delete" }))) return;
      cancel();
      void remove(message.id);
    },
    send: (text) => send(text),
    jumpTo: (id) => void jumpTo(id),
    openPhoto: setPhoto,
  }), [press, react, remove, send, jumpTo, cancel, confirm, bot.name]);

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

  const disconnect = async () => {
    settings.close();
    const sure = await confirm({
      title: "Disconnect Telegram?",
      text: "Hisaab signs out of your Telegram account and deletes your saved details. Your messages stay in Telegram.",
      action: "Disconnect",
      icon: <UnlinkIcon />,
    });
    if (sure) void onDisconnect();
  };

  const editLast = () => {
    const last = messages.findLast((m) => m.outgoing);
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
          <h1>{bot.name}</h1>
          <p className={chat.error ? "status down" : "status"}>{status}</p>
        </div>
        <div className="header-tools">
          <button className="icon-button" onClick={() => setSearching(!searching)} aria-expanded={searching} aria-label="Search messages" title="Search messages">
            <SearchIcon />
          </button>
          <button className="icon-button" {...settings.trigger} aria-label="Telegram settings" title="Telegram settings">
            <MoreIcon />
          </button>
        </div>
      </header>
      {searching && (
        <SearchPanel onClose={() => setSearching(false)} onOpen={(id) => { setSearching(false); void jumpTo(id); }} />
      )}
      {chat.error && <Banner error>{chat.error}</Banner>}
      {chat.notice && (
        <Banner action={{ label: "Dismiss", icon: <CloseIcon />, run: () => setNotice(null) }}>{chat.notice}</Banner>
      )}
      <MessageList
        messages={messages}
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
      {settings.anchor && (
        <Popover anchor={settings.anchor} label="Telegram settings" onClose={settings.close}>
          <div className="menu-items plain-menu">
            <span>@{bot.username}</span>
            <NotificationsItem onProblem={setNotice} />
            <SoundsItem />
            <button className="mobile-only" onClick={onLogout}><LogoutIcon /> Sign out</button>
            <button className="danger" onClick={() => void disconnect()}><UnlinkIcon /> Disconnect Telegram</button>
          </div>
        </Popover>
      )}
      {dragging && <div className="drop-zone"><UploadIcon />Drop files to attach them</div>}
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
