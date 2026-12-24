import { useEffect, useState } from "react";
import { formatSize } from "../format";
import { readTopic } from "../topics";
import type { PendingMessage } from "../types";
import { ClockIcon, CloseIcon, FileIcon, RetryIcon, TrashIcon, WarningIcon } from "./Icons";
import { linkify } from "./RichText";
import { TopicLabel } from "./Topics";

/** A temporary address for showing a file that is still on this device. */
export function useLocalImage(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return;
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}

function status({ failed, file, progress = 0 }: PendingMessage) {
  if (failed) return "Not confirmed";
  if (!file) return "Sending…";
  return progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : "Sending to Telegram…";
}

export function PendingBubble({ item, onRetry, onDiscard }: {
  item: PendingMessage;
  onRetry: (item: PendingMessage) => void;
  onDiscard: (key: string) => void;
}) {
  const { file, failed, progress = 0 } = item;
  const image = useLocalImage(file);
  const { topic, prompt, text } = readTopic(item);

  return (
    <div className="row mine">
      <div className="stack">
        <div className={`bubble ${failed ? "failed" : "sending"}`}>
          {topic && <TopicLabel topic={topic} prompt={prompt} />}
          {image && <img className="visual pending-image" src={image} alt={file!.name} />}
          {file && !image && (
            <div className="file">
              <span><FileIcon /></span>
              <span className="file-text">
                <strong>{item.mode === "voice" ? "Voice message" : file.name}</strong>
                <small>{formatSize(file.size)}</small>
              </span>
            </div>
          )}
          {text && <div className="text">{linkify(text)}</div>}
          {file && !failed && <progress value={progress} aria-label="Upload progress" />}
          <time>{failed ? <WarningIcon /> : <ClockIcon />}{status(item)}</time>
        </div>
        {failed && (
          <div className="failed-actions">
            <button onClick={() => onRetry(item)}><RetryIcon />Retry</button>
            <button onClick={() => onDiscard(item.key)}><TrashIcon />Discard</button>
          </div>
        )}
        {file && !failed && progress < 1 && (
          <div className="failed-actions">
            <button onClick={() => onDiscard(item.key)}><CloseIcon />Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}
