import { useState } from "react";
import { downloadUrl } from "../api";
import { colourEmoji } from "../format";
import { readTopic } from "../topics";
import type { Message, MessageActions } from "../types";
import { CopyIcon, DownloadIcon, EditIcon, ReplyIcon, SmileIcon, TrashIcon } from "./Icons";

const QUICK = 6;

export function MessageMenu({ message, reactions, actions, onDone }: {
  message: Message;
  reactions: string[];
  actions: MessageActions;
  onDone: () => void;
}) {
  const [all, setAll] = useState(false);
  const { media } = message;
  const { text } = readTopic(message);
  const mine = message.reactions.find((r) => r.mine)?.emoji;
  const editable =
    message.outgoing && !message.forwarded && (message.text || media) &&
    !["voice", "round", "sticker"].includes(media?.kind ?? "");
  const act = (action: () => void) => () => { onDone(); action(); };

  return (
    <div className="message-menu">
      {reactions.length > 0 && (
        <div className={all ? "emoji-grid all" : "emoji-grid"} aria-label="React">
          {(all ? reactions : reactions.slice(0, QUICK)).map((emoji) => (
            <button key={emoji} aria-pressed={emoji === mine} aria-label={`React ${emoji}`}
              onClick={act(() => actions.react(message, emoji))}>
              {colourEmoji(emoji)}
            </button>
          ))}
          {!all && (
            <button onClick={() => setAll(true)} aria-label="More reactions"><SmileIcon /></button>
          )}
        </div>
      )}
      {!all && (
        <div className="menu-items">
          <button onClick={act(() => actions.reply(message))}><ReplyIcon /> Reply</button>
          {text && (
            <button onClick={act(() => void navigator.clipboard.writeText(text))}>
              <CopyIcon /> Copy text
            </button>
          )}
          {media && (
            <a href={downloadUrl(message)} download onClick={onDone}><DownloadIcon /> Download</a>
          )}
          {editable && (
            <button onClick={act(() => actions.edit(message))}><EditIcon /> Edit</button>
          )}
          <button className="danger" onClick={act(() => actions.remove(message))}>
            <TrashIcon /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
