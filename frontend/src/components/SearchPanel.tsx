import { useEffect, useState } from "react";
import { api } from "../api";
import { dayLabel, formatTime, summary } from "../format";
import { useBot } from "../hooks/useBot";
import { withoutNews } from "../news";
import { withoutSetup } from "../topics";
import type { Message } from "../types";
import { CloseIcon, SearchIcon } from "./Icons";
import { KindIcon } from "./KindIcon";

export function SearchPanel({ onOpen, onClose }: {
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const bot = useBot();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setResults(null);
    setFailed(false);
    const wanted = query.trim();
    if (!wanted) return;
    let stale = false;
    const timer = setTimeout(() => {
      api.search(wanted).then(
        (found) => { if (!stale) setResults(withoutNews(withoutSetup(found))); },
        () => { if (!stale) setFailed(true); },
      );
    }, 350);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <section className="search" aria-label="Search messages"
      onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="search-bar">
        <SearchIcon />
        <input type="search" value={query} maxLength={200} autoFocus placeholder="Search this chat"
          aria-label="Search this chat" onChange={(e) => setQuery(e.target.value)} />
        <button className="icon-button" onClick={onClose} aria-label="Close search"><CloseIcon /></button>
      </div>
      {query.trim() && (
        <div className="search-results" aria-live="polite">
          {failed && <p>Search didn't work. Try again.</p>}
          {!failed && !results && <p>Searching…</p>}
          {results?.length === 0 && <p>No messages found</p>}
          {results?.map((m) => (
            <button key={m.id} onClick={() => onOpen(m.id)}>
              <small>{m.outgoing ? "You" : bot.name} · {dayLabel(m.sent_at)}, {formatTime(m.sent_at)}</small>
              <span className="with-icon"><KindIcon message={m} /><span>{summary(m)}</span></span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
