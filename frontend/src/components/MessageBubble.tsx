import { useState } from "react";
import { previewUrl } from "../api";
import { colourEmoji, formatFull, formatTime, summary } from "../format";
import { useBot } from "../hooks/useBot";
import type { Message, MessageActions } from "../types";
import { MoreIcon, ReplyIcon, TicksIcon } from "./Icons";
import { MediaView } from "./MediaView";
import { MessageMenu } from "./MessageMenu";
import { Popover, usePopover } from "./Popover";
import { RichText } from "./RichText";

interface Props {
  message: Message;
  /** The message this one answers, when it is loaded. */
  original?: Message;
  read: boolean;
  highlighted: boolean;
  /** Sent just after another by the same side, so it sits closer. */
  follows: boolean;
  reactions: string[];
  actions: MessageActions;
}

export function MessageBubble({ message, original, read, highlighted, follows, reactions, actions }: Props) {
  const bot = useBot();
  const [busy, setBusy] = useState(false);
  const menu = usePopover();
  const { media, preview, extra } = message;
  const bare = media?.kind === "sticker" || media?.kind === "round";

  const press = async (row: number, column: number) => {
    setBusy(true);
    await actions.press(message.id, row, column);
    setBusy(false);
  };

  return (
    <div
      className={`row ${message.outgoing ? "mine" : "theirs"} ${highlighted ? "highlighted" : ""} ${follows ? "follows" : ""}`}
      data-message={message.id}
    >
      <div className="stack">
        <div className="bubble-line">
          <div className={bare ? "bubble bare" : "bubble"}>
            <span className="sr-only">{message.outgoing ? "You said: " : `${bot.name} said: `}</span>
            {message.forwarded && <span className="forwarded">Forwarded</span>}
            {message.reply_to && (
              <button className="quote" onClick={() => actions.jumpTo(message.reply_to!)}>
                <strong>{original ? (original.outgoing ? "You" : bot.name) : "Reply"}</strong>
                <span>{original ? summary(original) : "Go to the earlier message"}</span>
              </button>
            )}
            {media && <MediaView message={message} onOpenPhoto={actions.openPhoto} />}
            {extra && (extra.url
              ? <a href={extra.url} target="_blank" rel="noreferrer noopener">{extra.label} ↗</a>
              : <span className="extra">{extra.label}</span>)}
            {message.text && (
              <RichText text={message.text} entities={message.entities} onCommand={actions.send} />
            )}
            {preview && (
              <a className="link-preview" href={preview.url} target="_blank" rel="noreferrer noopener">
                {preview.has_image && <img src={previewUrl(message)} alt="" loading="lazy" />}
                {preview.site && <small>{preview.site}</small>}
                {preview.title && <strong>{preview.title}</strong>}
                {preview.description && <span>{preview.description}</span>}
              </a>
            )}
            <time dateTime={message.sent_at} title={formatFull(message.sent_at)}>
              {message.edited && "edited · "}
              {formatTime(message.sent_at)}
              {message.outgoing && (
                <span className="ticks" role="img" aria-label={read ? "Read" : "Sent"}>
                  <TicksIcon double={read} />
                </span>
              )}
            </time>
          </div>
          <div className="bubble-actions">
            <button className="reply-button" onClick={() => actions.reply(message)} aria-label="Reply" title="Reply">
              <ReplyIcon />
            </button>
            <button {...menu.trigger} aria-label="React and more" title="React and more"><MoreIcon /></button>
          </div>
        </div>
        {message.reactions.length > 0 && (
          <div className="reactions">
            {message.reactions.map((r) => (
              <button key={r.emoji} aria-pressed={r.mine} aria-label={`${r.emoji} ${r.count}`}
                title={r.mine ? "Remove your reaction" : "React with this too"}
                onClick={() => actions.react(message, r.emoji)}>
                {colourEmoji(r.emoji)}{r.count > 1 && ` ${r.count}`}
              </button>
            ))}
          </div>
        )}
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
      {menu.anchor && (
        <Popover anchor={menu.anchor} label="Message options" onClose={menu.close}>
          <MessageMenu message={message} reactions={reactions} actions={actions} onDone={menu.close} />
        </Popover>
      )}
    </div>
  );
}
