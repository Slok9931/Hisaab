import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dayLabel } from "../format";
import { useBot } from "../hooks/useBot";
import type { Message, MessageActions, PendingMessage } from "../types";
import { DownIcon } from "./Icons";
import { Logo } from "./Logo";
import { MessageBubble } from "./MessageBubble";
import { PendingBubble } from "./PendingBubble";

const SUGGESTIONS = ["What's on my list today?", "Show my recent expenses", "Any job follow-ups?"];
const REPLY_WINDOW_MS = 45_000;
const HIGHLIGHT_MS = 2000;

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
  const keepFromBottom = useRef<number | null>(null);
  const pendingCount = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const scrollToBottom = () => box.current?.scrollTo({ top: box.current.scrollHeight });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (pending.length > pendingCount.current) atBottom.current = true; // You just sent something.
    pendingCount.current = pending.length;
    if (keepFromBottom.current !== null) {
      el.scrollTop = el.scrollHeight - keepFromBottom.current;
      keepFromBottom.current = null;
    } else if (atBottom.current) {
      scrollToBottom();
    }
  }, [messages, pending, typing, draft]);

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
    setShowJump(!atBottom.current);
  };

  const loadOlder = async () => {
    setLoadingOlder(true);
    keepFromBottom.current = box.current!.scrollHeight - box.current!.scrollTop;
    await props.onLoadOlder();
    setLoadingOlder(false);
  };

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
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => props.actions.send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {hasMore && (
            <button className="load-older" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? "Loading…" : "Load earlier messages"}
            </button>
          )}
          {messages.map((message, i) => {
            const day = dayLabel(message.sent_at);
            return (
              <Fragment key={message.id}>
                {(i === 0 || day !== dayLabel(messages[i - 1].sent_at)) && (
                  <div className="day"><span>{day}</span></div>
                )}
                <MessageBubble
                  message={message}
                  original={message.reply_to ? byId.get(message.reply_to) : undefined}
                  read={message.id <= props.readUpTo}
                  highlighted={message.id === highlighted}
                  reactions={props.reactions}
                  actions={props.actions}
                />
              </Fragment>
            );
          })}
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
        <button className="jump" onClick={scrollToBottom} aria-label="Jump to latest message">
          <DownIcon />
        </button>
      )}
    </div>
  );
}
