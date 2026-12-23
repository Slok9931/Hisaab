import { useState } from "react";
import { avatarUrl } from "../api";
import { useBot } from "../hooks/useBot";

/** The bot's Telegram photo. Until it loads, shows Instinct's bundled picture or an initial. */
export function BotAvatar() {
  const bot = useBot();
  const [loaded, setLoaded] = useState(false);
  return (
    <span className="bot-avatar" aria-hidden="true">
      {/instinct/i.test(bot.name) ? <img src="/instinct.jpg" alt="" /> : [...bot.name][0]}
      <img src={avatarUrl(bot)} alt="" hidden={!loaded} onLoad={() => setLoaded(true)} />
    </span>
  );
}
