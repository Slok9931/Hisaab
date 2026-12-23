import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { Message, PendingMessage } from "../types";
import { DownIcon } from "./Icons";
import { Logo } from "./Logo";
import { MessageBubble } from "./MessageBubble";

const SUGGESTIONS = ["What's on my list today?", "Show my recent expenses", "Any job follow-ups?"];
const REPLY_WINDOW_MS = 45_000;

function dayLabel(iso: string) {
  const day = new Date(iso).toDateString();
  if (day === new Date().toDateString()) return "Today";
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return "Yesterday";
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
}

interface Props {
  messages: Message[];
  pending: PendingMessage[];
  loading: boolean;
  hasMore: boolean;
  onLoadOlder: () => Promise<void>;
  onSend: (text: string) => void;
  onRetry: (item: PendingMessage) => void;
  onDiscard: (key: string) => void;
  onPress: (id: number, row: number, column: number) => Promise<void>;
}

export function MessageList(props: Props) {
  const { messages, pending, loading, hasMore } = props;
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const keepFromBottom = useRef<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const scrollToBottom = () => box.current?.scrollTo({ top: box.current.scrollHeight });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (keepFromBottom.current !== null) {
      el.scrollTop = el.scrollHeight - keepFromBottom.current;
      keepFromBottom.current = null;
    } else if (atBottom.current) {
      scrollToBottom();
    }
  }, [messages, pending]);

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
    !pending.length && !!last?.outgoing && Date.now() - Date.parse(last.sent_at) < REPLY_WINDOW_MS;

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
              <p>Tell Instinct what you spent, applied for or need to do.</p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => props.onSend(s)}>{s}</button>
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
                <MessageBubble message={message} onPress={props.onPress} />
              </Fragment>
            );
          })}
          {pending.map((item) => (
            <div className="row mine" key={item.key}>
              <div className="stack">
                <div className={`bubble ${item.failed ? "failed" : "sending"}`}>
                  <p>{item.text}</p>
                  <time>{item.failed ? "Not confirmed" : "Sending…"}</time>
                </div>
                {item.failed && (
                  <div className="failed-actions">
                    <button onClick={() => props.onRetry(item)}>Retry</button>
                    <button onClick={() => props.onDiscard(item.key)}>Discard</button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {awaitingReply && (
            <div className="row theirs">
              <div className="bubble typing" aria-label="Waiting for Instinct">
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
