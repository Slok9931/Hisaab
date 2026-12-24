import type { Message } from "../types";
import { FileIcon, ImageIcon, MicIcon, MusicIcon, StickerIcon, VideoIcon } from "./Icons";

/** What a message has attached, as a small picture. Nothing for plain text. */
export function KindIcon({ message }: { message: Message }) {
  switch (message.media?.kind) {
    case undefined: return null;
    case "photo": return <ImageIcon />;
    case "video": case "gif": case "round": return <VideoIcon />;
    case "voice": return <MicIcon />;
    case "audio": return <MusicIcon />;
    case "sticker": return <StickerIcon />;
    default: return <FileIcon />;
  }
}
