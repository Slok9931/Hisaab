import { useState } from "react";
import type { Message } from "../types";

const URL_PATTERN = /(https?:\/\/[^\s<>]+[^\s<>.,!?)\]])/g;

/** Renders text as React nodes (never as HTML), turning web addresses into links. */
function linkify(text: string) {
  return text.split(URL_PATTERN).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a>
    ) : (
      part
    ),
  );
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

interface Props {
  message: Message;
  onPress: (id: number, row: number, column: number) => Promise<void>;
}

export function MessageBubble({ message, onPress }: Props) {
  const [busy, setBusy] = useState(false);

  const press = async (row: number, column: number) => {
    setBusy(true);
    await onPress(message.id, row, column);
    setBusy(false);
  };

  return (
    <div className={`row ${message.outgoing ? "mine" : "theirs"}`}>
      <div className="stack">
        <div className="bubble">
          <span className="sr-only">{message.outgoing ? "You said: " : "Instinct said: "}</span>
          {message.attachment && (
            <span className="attachment">{message.attachment} · open in Telegram</span>
          )}
          {message.text && <p>{linkify(message.text)}</p>}
          <time dateTime={message.sent_at}>
            {message.edited && "edited · "}
            {formatTime(message.sent_at)}
          </time>
        </div>
        {message.buttons.map((row, i) => (
          <div className="bot-buttons" key={i}>
            {row.map((button) =>
              button.kind === "link" ? (
                <a key={button.column} href={button.url!} target="_blank" rel="noreferrer noopener">
                  {button.text} ↗
                </a>
              ) : (
                <button
                  key={button.column}
                  disabled={busy || button.kind === "unsupported"}
                  title={button.kind === "unsupported" ? "Available in Telegram" : undefined}
                  onClick={() => press(button.row, button.column)}
                >
                  {button.text}
                </button>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
