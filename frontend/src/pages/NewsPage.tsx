import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import {
  AllIcon, CheckIcon, CloseIcon, DoneIcon, NewsIcon, OptionsIcon, RetryIcon, SavedIcon, SearchIcon, TagIcon,
} from "../components/Icons";
import { StoryCard } from "../components/news/StoryCard";
import { StoryReader } from "../components/news/StoryReader";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { useConfirm } from "../components/ui/Confirm";
import { Options } from "../components/ui/Options";
import { SidePanel } from "../components/ui/SidePanel";
import { isPhone } from "../device";
import { useNews } from "../hooks/useNews";
import { byDayAndImportance, dayOf, found, IMPORTANCE } from "../news";
import { clearNotifications } from "../push";
import { dayName, groupByDay } from "../tasks";
import type { Importance, Story } from "../types";

const VIEWS = {
  new: { name: "New", icon: <NewsIcon /> },
  all: { name: "All", icon: <AllIcon /> },
  saved: { name: "Saved", icon: <SavedIcon /> },
};
type View = keyof typeof VIEWS;
const LEVELS = Object.keys(IMPORTANCE) as Importance[];

export function NewsPage({ openId, onSignedOut }: { openId: string | null; onSignedOut: () => void }) {
  const { stories, error, setError, load, save } = useNews(onSignedOut);
  const [view, setView] = useState<View>("new");
  const [level, setLevel] = useState<Importance | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  /** Opened while looking at what is new. They stay there until you leave, or they would jump away. */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const topics = usePopover();
  const confirm = useConfirm();
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const lookedFor = useRef<string | null>(null);

  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [view, level, topic]);

  const setSeen = (ids: string[], seen: boolean) => {
    const chosen = new Set(ids);
    const at = new Date().toISOString();
    return save(
      () => (seen ? api.news.see(ids) : Promise.all(ids.map((id) => api.news.change(id, { seen })))),
      (now) => now.map((s) => (chosen.has(s.id) ? { ...s, seen_at: seen ? s.seen_at ?? at : null } : s)),
    );
  };
  const setSaved = (story: Story, saved: boolean) =>
    void save(() => api.news.change(story.id, { saved }), (now) => now.map((s) => (s.id === story.id ? { ...s, saved } : s)));
  const open = (story: Story) => {
    setReading(story.id);
    setKept((now) => new Set(now).add(story.id));
    if (!story.seen_at) void setSeen([story.id], true);
    void clearNotifications(`news-${story.id}`);
  };
  const close = () => setReading(null);
  const show = (next: View) => { setView(next); setKept(new Set()); };
  const remove = async (story: Story) => {
    if (!(await confirm({ title: "Delete this story?", text: `“${story.title}” will be gone for good.`, action: "Delete" }))) return;
    setReading(null);
    void save(() => api.news.remove(story.id), (now) => now.filter((s) => s.id !== story.id));
  };

  // A notification was pressed. The story may be newer than what is on the page.
  useEffect(() => {
    if (!openId || !stories) return;
    const story = stories.find((s) => s.id === openId);
    if (story) open(story);
    else if (lookedFor.current !== openId) {
      lookedFor.current = openId;
      return void load();
    }
    location.replace("#news");
  }, [openId, stories]);

  const shown = useMemo(() => {
    const words = query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    return (stories ?? []).filter((s) => (query !== null
      ? words.length > 0 && found(s, words)
      : (view === "all" || (view === "saved" ? s.saved : !s.seen_at || kept.has(s.id)))
        && (!level || s.importance === level) && (!topic || s.topic === topic)
    )).sort(byDayAndImportance);
  }, [stories, query, view, kept, level, topic]);
  const unseen = stories?.filter((s) => !s.seen_at) ?? [];
  const names = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of stories ?? []) if (s.topic) counts.set(s.topic, (counts.get(s.topic) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [stories]);

  const at = shown.findIndex((s) => s.id === reading);
  const story = stories?.find((s) => s.id === reading);

  const empty = (title: string, text: string, icon: ReactNode, more?: ReactNode) =>
    <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p>{more}</div>;

  const content = (): ReactNode => {
    if (!stories) return !error && <div className="skeleton" role="status" aria-label="Loading your news"><i /><i /><i /></div>;
    if (query !== null && !query.trim()) return empty("Search your news", "By title, text, topic or source.", <SearchIcon />);
    if (query !== null && !shown.length) return empty("Nothing found", "Try another word.", <SearchIcon />);
    if (!stories.length) {
      return empty("No news yet", "Your bot's stories appear here as soon as it adds one, and you get a notification for each.", <NewsIcon />,
        <p className="empty-hint">Once you have sent /start to the bot, it looks for important news every day. You can also ask for some in the <a href="#chat">chat</a>.</p>);
    }
    return (
      <>
        {query === null && (
          <div className="filters job-filters">
            <div className="segments" role="radiogroup" aria-label="Importance">
              {([null, ...LEVELS]).map((l) => <button key={l ?? "all"} role="radio" aria-checked={l === level} onClick={() => setLevel(l)}>{l ? IMPORTANCE[l].name : "Any"}</button>)}
            </div>
            {names.length > 0 && <button className={topic ? "choice set" : "choice"} {...topics.trigger}><TagIcon /><span>{topic ?? "Topic"}</span></button>}
            {topic && <button className="icon-button" onClick={() => setTopic(null)} aria-label="All topics"><CloseIcon /></button>}
            {view === "new" && shown.some((s) => !s.seen_at) && (
              <button className="choice see-all" onClick={() => { setKept(new Set()); void setSeen(shown.map((s) => s.id), true); }}><CheckIcon /><span>Mark all as seen</span></button>
            )}
          </div>
        )}
        {shown.length ? [...groupByDay(shown, dayOf)].map(([day, items]) => (
          <section key={day} className="group">
            <div className="group-heading"><h2>{dayName(day)} <small>{items.length}</small></h2></div>
            <ul className="story-grid">
              {items.map((s) => (
                <StoryCard key={s.id} story={s} active={s.id === reading} onOpen={() => open(s)}
                  onSeen={(seen) => {
                    setKept((now) => new Set([...now].filter((id) => id !== s.id)));
                    void setSeen([s.id], seen);
                  }}
                  onSaved={(saved) => setSaved(s, saved)} />
              ))}
            </ul>
          </section>
        )) : level || topic ? empty("Nothing here", "No story fits what you chose above.", <OptionsIcon />)
          : view === "saved" ? empty("Nothing saved", "Save a story to find it here. Saved ones are kept for as long as you like.", <SavedIcon />)
          : empty("You're all caught up", "New stories appear here as soon as your bot adds them.", <DoneIcon />)}
      </>
    );
  };

  const panel = story && (
    <StoryReader story={story} onClose={close}
      onBefore={at > 0 ? () => open(shown[at - 1]) : undefined}
      onAfter={at >= 0 && at < shown.length - 1 ? () => open(shown[at + 1]) : undefined}
      onUnsee={() => { close(); void setSeen([story.id], false); }}
      onSaved={(saved) => setSaved(story, saved)} onRemove={() => void remove(story)} />
  );

  return (
    <main className={panel && !phone ? "tasks news with-editor" : "tasks news"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <div><h1>{query !== null ? "Search" : "News"}</h1></div>
          <div className="header-tools">
            <button className="icon-button" aria-label={query === null ? "Search news" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>
              {query === null ? <SearchIcon /> : <CloseIcon />}
            </button>
          </div>
        </header>
        {query !== null ? (
          <div className="task-search">
            <SearchIcon />
            <input type="search" autoFocus value={query} maxLength={100} placeholder="Search news" aria-label="Search news"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
          </div>
        ) : (
          <div className="views" role="tablist" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={v === view} aria-label={VIEWS[v].name} title={VIEWS[v].name} onClick={() => show(v)}>
                {VIEWS[v].icon}<span>{VIEWS[v].name}</span>{v === "new" && unseen.length > 0 && <small>{unseen.length}</small>}
              </button>
            ))}
          </div>
        )}
        {error && (
          <Banner error action={stories
            ? { label: "Dismiss", icon: <CloseIcon />, run: () => setError(null) }
            : { label: "Try again", icon: <RetryIcon />, run: () => void load() }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}><div className="tasks-inner">{content()}</div></div>
      </div>
      {panel && (phone
        ? <Sheet label="Story" onClose={close}>{panel}</Sheet>
        : <SidePanel label="Story" onClose={close}>{panel}</SidePanel>)}
      {topics.anchor && (
        <Popover anchor={topics.anchor} label="Topic" onClose={topics.close}>
          <div className="picker category-options"><Options<string | null> label="Topic" value={topic} onPick={(t) => { setTopic(t); topics.close(); }}
            options={[{ value: null, label: "All topics", icon: <TagIcon /> }, ...names.map(([name, count]) => ({ value: name, label: name, hint: String(count), icon: <TagIcon /> }))]} /></div>
        </Popover>
      )}
    </main>
  );
}
