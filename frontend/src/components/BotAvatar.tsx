import { useState } from "react";
import { avatarUrl } from "../api";

/** The bundled picture shows at once, and stays if the current Telegram photo can't be loaded. */
export function BotAvatar() {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className="bot-avatar" aria-hidden="true">
      <img src="/instinct.jpg" alt="" />
      <img src={avatarUrl} alt="" hidden={!loaded} onLoad={() => setLoaded(true)} />
    </span>
  );
}
