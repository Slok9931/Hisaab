import { createContext, useContext } from "react";
import type { Bot } from "../types";

/** The bot this person chats with. */
export const BotContext = createContext<Bot>({ username: "", name: "Bot" });
export const useBot = () => useContext(BotContext);

/** The only one Hisaab works with. The server decides, see backend/app/connections.py. */
export const BOT_USERNAME = "instinct_telegram_bot";
