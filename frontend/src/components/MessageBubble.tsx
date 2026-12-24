import { useRef, useState } from "react";
import { previewUrl } from "../api";
import { colourEmoji, formatFull, formatTime, summary } from "../format";
import { useBot } from "../hooks/useBot";
import { useMessageGestures } from "../hooks/useMessageGestures";
import { readTopic } from "../topics";
import type { Message, MessageActions } from "../types";
import { ForwardedIcon, LinkOutIcon, MoreIcon, ReplyIcon, TicksIcon } from "./Icons";
import { KindIcon } from "./KindIcon";
import { MediaView } from "./MediaView";
import { MessageMenu } from "./MessageMenu";
import { Popover, usePopover } from "./Popover";
import { RichText } from "./RichText";
import { TopicLabel } from "./Topics";

interface Props {
  message: Message;
  /** The message this one answers, when it is loaded. */
  original?: Message;
  read: boolean;
  highlighted: boolean;
  /** Sent just after another by the same side, so it sits closer. */
  follows: boolean;
  /** Another from the same side comes right after. */
  followed: boolean;
  reactions: string[];
  actions: MessageActions;
}

export function MessageBubble({ message, original, read, highlighted, follows, followed, reactions, actions }: Props) {
  const bot = useBot();
  const [busy, setBusy] = useState(false);
  const menu = usePopover();
  const row = useRef<HTMLDivElement>(null);
  const gestures = useMessageGestures(() => menu.openAt(row.current!), () => actions.reply(message));
  const { media, preview, extra } = message;
  const { topic, prompt, text, entities } = readTopic(message);
  const bare = media?.kind === "sticker" || media?.kind === "round";
  const visual = media?.kind === "photo" || media?.kind === "video" || media?.kind === "gif";
  const time = `${message.edited ? "edited · " : ""}${formatTime(message.sent_at)}`;
  const sound = media?.kind === "voice" || media?.kind === "audio";
  const inline = !preview && (!!text || sound);
  const overlay = visual && !text && !preview;

  const press = async (row: number, column: number) => {
    setBusy(true);
    await actions.press(message.id, row, column);
    setBusy(false);
  };

  return (
    <div
      className={`row ${message.outgoing ? "mine" : "theirs"} ${highlighted ? "highlighted" : ""} ${follows ? "follows" : ""} ${followed ? "followed" : ""}`}
      ref={row}
      data-message={message.id}
      {...gestures}
    >
      <span className="swipe-hint" aria-hidden="true"><ReplyIcon /></span>
      <div className="stack">
        <div className="bubble-line">
          <div className={`bubble ${bare ? "bare" : ""} ${visual ? "has-visual" : ""}`}>
            <span className="sr-only">{message.outgoing ? "You said: " : `${bot.name} said: `}</span>
            {message.forwarded && <span className="forwarded"><ForwardedIcon />Forwarded</span>}
            {message.reply_to && (
              <button className="quote" onClick={() => actions.jumpTo(message.reply_to!)}>
                <strong>{original ? (original.outgoing ? "You" : bot.name) : "Reply"}</strong>
                <span className="with-icon">
                  {original && <KindIcon message={original} />}
                  <span>{original ? summary(original) : "Go to the earlier message"}</span>
                </span>
              </button>
            )}
            {topic && <TopicLabel topic={topic} prompt={prompt} />}
            {media && <MediaView message={message} onOpenPhoto={actions.openPhoto} />}
            {extra && (extra.url
              ? <a href={extra.url} target="_blank" rel="noreferrer noopener">{extra.label} <LinkOutIcon /></a>
              : <span className="extra">{extra.label}</span>)}
            {text && (
              <RichText
                text={text}
                entities={entities}
                onCommand={actions.send}
                reserve={inline && <span className={message.outgoing ? "reserve ticked" : "reserve"} data-time={time} />}
              />
            )}
            {preview && (
              <a className="link-preview" href={preview.url} target="_blank" rel="noreferrer noopener">
                {preview.has_image && <img src={previewUrl(message)} alt="" loading="lazy" />}
                {preview.site && <small>{preview.site}</small>}
                {preview.title && <strong>{preview.title}</strong>}
                {preview.description && <span>{preview.description}</span>}
              </a>
            )}
            <time className={inline ? "inline" : overlay ? "overlay" : ""} dateTime={message.sent_at} title={formatFull(message.sent_at)}>
              {time}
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
                  {button.text} <LinkOutIcon />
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
