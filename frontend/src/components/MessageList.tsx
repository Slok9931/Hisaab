import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dayLabel } from "../format";
import { useBot } from "../hooks/useBot";
import { withTopic } from "../topics";
import type { Message, MessageActions, PendingMessage } from "../types";
import { BriefcaseIcon, DownIcon, OlderIcon, TasksIcon, WalletIcon } from "./Icons";
import { Logo } from "./Logo";
import { MessageBubble } from "./MessageBubble";
import { PendingBubble } from "./PendingBubble";

const SUGGESTIONS = [
  { text: "What's on my list today?", topic: "task", icon: <TasksIcon /> },
  { text: "Show my recent expenses", topic: "expense", icon: <WalletIcon /> },
  { text: "Any job follow-ups?", topic: "job", icon: <BriefcaseIcon /> },
] as const;
const REPLY_WINDOW_MS = 45_000;
const HIGHLIGHT_MS = 2000;
const GROUP_MS = 5 * 60_000;
const LOAD_OLDER_PX = 300;

const isFollowUp = (message?: Message, previous?: Message) =>
  !!message && !!previous && previous.outgoing === message.outgoing &&
  Date.parse(message.sent_at) - Date.parse(previous.sent_at) < GROUP_MS;

/** Each day is its own section, so its label stays in view only while that day does. */
function byDay(messages: Message[]) {
  const days: { label: string; items: Message[] }[] = [];
  for (const message of messages) {
    const label = dayLabel(message.sent_at);
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1)!.items.push(message);
  }
  return days;
}

interface Props {
  messages: Message[];
  pending: PendingMessage[];
  loading: boolean;
  hasMore: boolean;
  typing: boolean;
  draft: string | null;
  readUpTo: number;
  reactions: string[];
  actions: MessageActions;
  /** A message to scroll to. A new object scrolls again. */
  target: { id: number } | null;
  onLoadOlder: () => Promise<void>;
  onRetry: (item: PendingMessage) => void;
  onDiscard: (key: string) => void;
}

export function MessageList(props: Props) {
  const { messages, pending, loading, hasMore, typing, draft, target } = props;
  const bot = useBot();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  /** Where you are, measured from the end, so adding older messages above doesn't move you. */
  const fromBottom = useRef(0);
  const firstId = useRef(0);
  const busy = useRef(false);
  const pendingCount = useRef(0);
  const [seenId, setSeenId] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const days = useMemo(() => byDay(messages), [messages]);

  const scrollToBottom = () => box.current?.scrollTo({ top: box.current.scrollHeight });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (pending.length > pendingCount.current) atBottom.current = true; // You just sent something.
    pendingCount.current = pending.length;
    const first = messages[0]?.id ?? 0;
    if (atBottom.current) {
      scrollToBottom();
      setSeenId(messages.at(-1)?.id ?? 0);
    } else if (first < firstId.current) {
      el.scrollTop = el.scrollHeight - fromBottom.current;
    }
    firstId.current = first;
    fromBottom.current = el.scrollHeight - el.scrollTop;
  }, [messages, pending, typing, draft]);

  // Opening the keyboard or a taller message box makes the list shorter.
  useEffect(() => {
    const resized = new ResizeObserver(() => atBottom.current && scrollToBottom());
    resized.observe(box.current!);
    return () => resized.disconnect();
  }, []);

  useEffect(() => {
    if (!target) return;
    atBottom.current = false;
    box.current?.querySelector(`[data-message="${target.id}"]`)?.scrollIntoView({ block: "center" });
    setHighlighted(target.id);
    const timer = setTimeout(() => setHighlighted(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [target]);

  const onScroll = () => {
    const el = box.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    fromBottom.current = el.scrollHeight - el.scrollTop;
    setShowJump(!atBottom.current);
    if (atBottom.current) setSeenId(messages.at(-1)?.id ?? 0);
    else if (el.scrollTop < LOAD_OLDER_PX && hasMore) void loadOlder();
  };

  const loadOlder = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoadingOlder(true);
    await props.onLoadOlder();
    setLoadingOlder(false);
    busy.current = false;
  };

  const unseen = showJump ? messages.filter((m) => !m.outgoing && m.id > seenId).length : 0;
  const last = messages.at(-1);
  const awaitingReply =
    !pending.length && !!last?.outgoing && !last.reactions.length &&
    Date.now() - Date.parse(last.sent_at) < REPLY_WINDOW_MS;

  return (
    <div className="timeline-wrap">
      <div className="timeline" ref={box} onScroll={onScroll} role="log" aria-label="Messages">
        <div className="timeline-inner">
          {loading && (
            <div className="skeletons" aria-label="Loading messages">
              <span /><span /><span />
            </div>
          )}
          {!loading && !messages.length && !pending.length && (
            <div className="empty">
              <Logo size={64} />
              <h2>Start the conversation</h2>
              <p>Tell {bot.name} what you spent, applied for or need to do.</p>
              <div className="chips">
                {SUGGESTIONS.map(({ text, topic, icon }) => (
                  <button key={text} onClick={() => props.actions.send(withTopic(topic, text))}>{icon}{text}</button>
                ))}
              </div>
            </div>
          )}
          {hasMore && (
            <button className="load-older" onClick={loadOlder} disabled={loadingOlder}>
              <OlderIcon />{loadingOlder ? "Loading…" : "Load earlier messages"}
            </button>
          )}
          {days.map(({ label, items }) => (
            <section key={label} aria-label={label}>
              <div className="day"><span>{label}</span></div>
              {items.map((message, i) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  original={message.reply_to ? byId.get(message.reply_to) : undefined}
                  read={message.id <= props.readUpTo}
                  follows={isFollowUp(message, items[i - 1])}
                  followed={isFollowUp(items[i + 1], message)}
                  highlighted={message.id === highlighted}
                  reactions={props.reactions}
                  actions={props.actions}
                />
              ))}
            </section>
          ))}
          {pending.map((item) => (
            <PendingBubble key={item.key} item={item} onRetry={props.onRetry} onDiscard={props.onDiscard} />
          ))}
          {draft ? (
            <div className="row theirs">
              <div className="stack">
                <div className="bubble drafting"><div className="text">{draft}</div></div>
              </div>
            </div>
          ) : (typing || awaitingReply) && (
            <div className="row theirs">
              <div className="bubble typing" aria-label={`Waiting for ${bot.name}`}>
                <i /><i /><i />
              </div>
            </div>
          )}
        </div>
      </div>
      {showJump && (
        <button className="jump" onClick={scrollToBottom} aria-label={unseen ? `Jump to ${unseen} new messages` : "Jump to latest message"}>
          {unseen > 0 && <span>{unseen}</span>}
          <DownIcon />
        </button>
      )}
    </div>
  );
}
