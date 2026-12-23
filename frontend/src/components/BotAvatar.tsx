import { useState } from "react";
import { avatarUrl } from "../api";

/** Instinct's Telegram photo, or its initial when there is none. */
export function BotAvatar() {
  const [missing, setMissing] = useState(false);
  return (
    <span className="bot-avatar" aria-hidden="true">
      {missing ? "I" : <img src={avatarUrl} alt="" onError={() => setMissing(true)} />}
    </span>
  );
}
