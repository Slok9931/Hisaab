import { downloadUrl, mediaUrl, thumbUrl } from "../api";
import { formatDuration, formatSize } from "../format";
import type { Message } from "../types";
import { DownloadIcon, FileIcon } from "./Icons";

const MAX_WIDTH = 360;
const MAX_HEIGHT = 420;

/** Reserves the final space before loading, so the conversation doesn't jump. */
function shape(width: number | null, height: number | null) {
  if (!width || !height) return { width: 260 };
  const scale = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height, 1);
  return { width: Math.max(width * scale, 120), aspectRatio: `${width} / ${height}` };
}

export function MediaView({ message, onOpenPhoto }: {
  message: Message;
  onOpenPhoto: (id: number) => void;
}) {
  const media = message.media!;
  const src = mediaUrl(message);
  const poster = media.has_thumb ? thumbUrl(message) : undefined;
  const style = shape(media.width, media.height);

  switch (media.kind) {
    case "photo":
      return (
        <button className="photo" onClick={() => onOpenPhoto(message.id)} aria-label="Open photo">
          <img src={src} style={style} alt={message.text ? "" : "Photo"} loading="lazy" />
        </button>
      );
    case "gif":
      return media.mime.startsWith("video/") ? (
        <video className="visual" src={src} poster={poster} style={style}
          autoPlay loop muted playsInline aria-label="GIF" />
      ) : (
        <img className="visual" src={src} style={style} alt="GIF" loading="lazy" />
      );
    case "video":
    case "round":
      return (
        <video className={`visual ${media.kind}`} src={src} poster={poster} style={style}
          controls playsInline preload={poster ? "none" : "metadata"} />
      );
    case "sticker":
      if (media.mime === "video/webm") {
        return <video className="sticker" src={src} autoPlay loop muted playsInline aria-label="Sticker" />;
      }
      // Animated .tgs stickers have no browser player, so show their still picture.
      return (
        <img className="sticker" src={media.mime === "image/webp" ? src : poster} alt="Sticker" loading="lazy" />
      );
    case "voice":
    case "audio":
      return (
        <div className="audio">
          <span>
            {media.kind === "voice" ? "Voice message" : (media.name ?? "Audio")}
            {media.duration ? ` · ${formatDuration(media.duration)}` : ""}
          </span>
          <audio src={src} controls preload="none" />
        </div>
      );
    default:
      return (
        <a className="file" href={downloadUrl(message)} download>
          {poster ? <img src={poster} alt="" loading="lazy" /> : <span><FileIcon /></span>}
          <span className="file-text">
            <strong>{media.name ?? "File"}</strong>
            {media.size !== null && <small>{formatSize(media.size)}</small>}
          </span>
          <DownloadIcon />
        </a>
      );
  }
}
