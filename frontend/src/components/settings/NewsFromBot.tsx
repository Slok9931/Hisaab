import { useState } from "react";
import { api, errorMessage } from "../../api";
import { useBot } from "../../hooks/useBot";
import { CHAT_INSTRUCTIONS } from "../../news";
import { CheckIcon, CopyIcon, NewsIcon, SendIcon } from "../Icons";

/** How the bot adds news: by writing in the chat. */
export function NewsFromBot({ onProblem }: { onProblem: (text: string) => void }) {
  const bot = useBot();
  const [sent, setSent] = useState<"no" | "sending" | "yes">("no");
  const [copied, setCopied] = useState(false);

  const tellBot = async () => {
    setSent("sending");
    try {
      await api.send(CHAT_INSTRUCTIONS, null);
      setSent("yes");
    } catch (cause) {
      setSent("no");
      onProblem(errorMessage(cause));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CHAT_INSTRUCTIONS);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onProblem("Your browser didn't allow copying");
    }
  };
  const addExample = async () => {
    try {
      await api.news.example();
      location.hash = "#news";
    } catch (cause) {
      onProblem(errorMessage(cause));
    }
  };

  return (
    <section className="settings-card news-setup">
      <p>{bot.name || "Your bot"} adds a story by writing a message in the chat that starts with <b>#news</b>.{!bot.username && " Connect Telegram on the Chat page first."}</p>
      <details><summary>The exact words to tell it</summary><pre>{CHAT_INSTRUCTIONS}</pre></details>
      <div>
        {bot.username && (
          <button className="pill filled" onClick={() => void tellBot()} disabled={sent !== "no"}>
            {sent === "yes" ? <CheckIcon /> : <SendIcon />}{sent === "yes" ? `Sent to ${bot.name}` : `Send to ${bot.name}`}
          </button>
        )}
        <button className="pill" onClick={() => void copy()}>{copied ? <CheckIcon /> : <CopyIcon />}{copied ? "Copied" : "Copy"}</button>
        <button className="pill" onClick={() => void addExample()}><NewsIcon />Add an example</button>
      </div>
    </section>
  );
}
