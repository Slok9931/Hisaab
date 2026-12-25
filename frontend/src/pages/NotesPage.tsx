import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { AllIcon, CloseIcon, DoneIcon, MoreIcon, NotebookIcon, PlusIcon, RetryIcon, SearchIcon, TagIcon, TrashIcon, UndoIcon } from "../components/Icons";
import { NoteCard } from "../components/notes/NoteCard";
import { NotePane, prepareEditor } from "../components/notes/NotePane";
import { Popover, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { useConfirm } from "../components/ui/Confirm";
import { Options } from "../components/ui/Options";
import { isPhone } from "../device";
import { useNotes } from "../hooks/useNotes";
import { inOrder, labelsOf, nameOf, ORDERS, type Order } from "../notes";
import { useAppDispatch } from "../store";
import { editNote, newNote, removeNotes } from "../store/saver";
import type { NoteFields, NoteSummary } from "../types";

const ORDER_KEY = "hisaab:notes-order";
const TOAST_MS = 6000;
const SEARCH_MS = 250;
const savedOrder = () => {
  const saved = localStorage.getItem(ORDER_KEY);
  return saved && saved in ORDERS ? (saved as Order) : "edited";
};

/** All your notes, and the open one next to them. On phones it takes the whole screen. */
export function NotesPage({ openId }: { openId: string | null }) {
  const { notes, error, load, dismiss } = useNotes();
  const dispatch = useAppDispatch();
  const confirm = useConfirm();
  const [label, setLabel] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const [order, setOrder] = useState(savedOrder);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const menu = usePopover();
  const cameFromList = useRef(false);
  const before = useRef<string | null>(null);
  useEffect(() => { before.current = openId; }, [openId]);
  const phone = isPhone();

  useEffect(prepareEditor, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // The server looks through the whole text, of which only the start is here.
  const words = query?.trim() ?? "";
  useEffect(() => {
    setFound(new Set());
    if (!words) return;
    let old = false;
    const timer = setTimeout(() => void api.notes.search(words).then((ids) => { if (!old) setFound(new Set(ids)); }, () => undefined), SEARCH_MS);
    return () => { old = true; clearTimeout(timer); };
  }, [words]);

  const kept = useMemo(() => notes?.filter((n) => !n.trashed_at) ?? [], [notes]);
  const thrown = useMemo(() => notes?.filter((n) => n.trashed_at) ?? [], [notes]);
  const labels = useMemo(() => labelsOf(kept), [kept]);
  const chosen = label && labels.some(([name]) => name === label) ? label : null;
  const shown = useMemo(() => {
    const parts = words.toLowerCase().split(/\s+/).filter(Boolean);
    const list = query !== null
      ? (notes ?? []).filter((n) => parts.length > 0 && (found.has(n.id) || parts.every((w) => `${n.title} ${n.preview} ${n.labels.join(" ")}`.toLowerCase().includes(w))))
      : trash ? thrown : kept.filter((n) => !chosen || n.labels.includes(chosen));
    return inOrder(list, order);
  }, [notes, kept, thrown, query, words, found, trash, chosen, order]);

  /** With one open already, another takes its place, so that going back leads to the list. */
  const open = (id: string) => {
    if (location.hash.startsWith("#notes/")) location.replace(`#notes/${id}`); // Already so after the first of two quick taps.
    else {
      cameFromList.current = true;
      location.hash = `notes/${id}`;
    }
  };
  const close = () => {
    if (cameFromList.current) history.back();
    else location.replace("#notes");
    cameFromList.current = false;
  };
  const start = (fields?: NoteFields) => {
    setTrash(false);
    setQuery(null);
    open(dispatch(newNote(fields)));
  };
  /** With the label you are looking at. */
  const startHere = () => start(chosen && !trash ? { labels: [chosen] } : undefined);

  const throwAway = (note: NoteSummary) => {
    dispatch(editNote(note.id, { trashed: true }));
    setToast({ text: "Moved to the trash", undo: () => dispatch(editNote(note.id, { trashed: false })) });
    if (note.id === openId) close();
  };
  const remove = async (note: NoteSummary) => {
    if (!(await confirm({ title: "Delete this note?", text: `“${nameOf(note)}” will be gone for good.`, action: "Delete" }))) return;
    if (note.id === openId) close();
    dispatch(removeNotes([note.id], () => api.notes.remove(note.id)));
  };
  const emptyTrash = async () => {
    menu.close();
    if (!(await confirm({ title: "Empty the trash?", text: `${thrown.length === 1 ? "1 note" : `${thrown.length} notes`} will be gone for good.`, action: "Delete all" }))) return;
    if (thrown.some((n) => n.id === openId)) close();
    dispatch(removeNotes(thrown.map((n) => n.id), api.notes.emptyTrash));
  };

  const cards = (list: NoteSummary[]) => (
    <ul className="note-cards">
      {list.map((n) => <NoteCard key={n.id} note={n} active={n.id === openId} onOpen={() => open(n.id)} onPin={n.trashed_at ? undefined : () => dispatch(editNote(n.id, { pinned: !n.pinned }))} />)}
    </ul>
  );
  const empty = (title: string, text: string, icon: ReactNode, more?: ReactNode) => <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p>{more}</div>;

  const content = (): ReactNode => {
    if (!notes) return !error && <div className="skeleton" role="status" aria-label="Loading your notes"><i /><i /><i /></div>;
    if (query !== null) {
      if (!words) return empty("Search your notes", "Looks in titles, labels and everything you wrote.", <SearchIcon />);
      return shown.length ? cards(shown) : empty("Nothing found", "Try another word.", <SearchIcon />);
    }
    if (trash) return shown.length ? <><p className="notes-hint">Notes stay here for 30 days.</p>{cards(shown)}</> : empty("The trash is empty", "Notes you throw away stay here for 30 days.", <TrashIcon />);
    if (!shown.length) return empty("Write something down", "Ideas, lectures, lists, code. It saves by itself.", <NotebookIcon />, <button className="pill" onClick={startHere}>Write your first note</button>);
    const pinned = shown.filter((n) => n.pinned);
    const others = shown.filter((n) => !n.pinned);
    if (!pinned.length) return cards(others);
    return (
      <>
        <div className="group-heading"><h2>Pinned</h2></div>{cards(pinned)}
        {others.length > 0 && <><div className="group-heading"><h2>Others</h2></div>{cards(others)}</>}
      </>
    );
  };

  const summary = notes?.find((n) => n.id === openId);
  const tab = (name: string, icon: ReactNode, on: boolean, go: () => void, count?: number) => (
    <button key={name} role="tab" aria-selected={on} aria-label={name} title={name} onClick={go}>{icon}<span>{name}</span>{!!count && <small>{count}</small>}</button>
  );

  return (
    <main className={openId ? "notes open" : "notes"}>
      {!(openId && phone) && (
        <div className="tasks-main notes-list">
          <header className="tasks-header">
            <div><h1>{query !== null ? "Search" : trash ? "Trash" : "Notes"}</h1></div>
            <div className="header-tools">
              {!phone && query === null && !trash && <button className="pill new-note" aria-label="New note" title="New note" onClick={startHere}><PlusIcon /><span>New note</span></button>}
              <button className="icon-button" aria-label={query === null ? "Search notes" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>{query === null ? <SearchIcon /> : <CloseIcon />}</button>
              <button className="icon-button" {...menu.trigger} aria-label="Order and trash"><MoreIcon /></button>
            </div>
          </header>
          {query !== null ? (
            <div className="task-search">
              <SearchIcon />
              <input type="search" autoFocus value={query} maxLength={200} placeholder="Search notes" aria-label="Search notes"
                onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
            </div>
          ) : (labels.length > 0 || trash) && (
            <div className="views note-views" role="tablist" aria-label="Labels">
              {tab("All", <AllIcon />, !trash && !chosen, () => { setTrash(false); setLabel(null); }, kept.length)}
              {labels.map(([name, count]) => tab(name, <TagIcon />, !trash && chosen === name, () => { setTrash(false); setLabel(name); }, count))}
              {trash && tab("Trash", <TrashIcon />, true, () => undefined, thrown.length)}
            </div>
          )}
          {error && (
            <Banner error action={notes ? { label: "Dismiss", icon: <CloseIcon />, run: dismiss } : { label: "Try again", icon: <RetryIcon />, run: load }}>{error}</Banner>
          )}
          <div className="tasks-scroll"><div className="tasks-inner">{content()}</div></div>
          {phone && query === null && !trash && <button className="add-button" onClick={startHere} aria-label="New note"><PlusIcon /></button>}
        </div>
      )}
      {openId && (
        <NotePane key={openId} id={openId} summary={summary} labels={labels.map(([name]) => name)} arrives={!before.current} onClose={close} onDuplicate={start}
          onTrash={() => summary && throwAway(summary)} onRemove={() => summary && void remove(summary)} onToast={(text) => setToast({ text })} />
      )}
      {toast && (
        <div className="toast" role="status">
          <DoneIcon /> {toast.text}
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}><UndoIcon /> Undo</button>}
        </div>
      )}
      {menu.anchor && (
        <Popover anchor={menu.anchor} label="Order and trash" onClose={menu.close}>
          <div className="picker">
            <Options<Order> label="Order" value={order} onPick={(o) => { setOrder(o); localStorage.setItem(ORDER_KEY, o); menu.close(); }}
              options={(Object.keys(ORDERS) as Order[]).map((value) => ({ value, label: ORDERS[value] }))} />
            <hr />
            <div className="options">
              <button onClick={() => { setTrash(!trash); setQuery(null); menu.close(); }}>{trash ? <NotebookIcon /> : <TrashIcon />}<span>{trash ? "Back to the notes" : "Trash"}</span>{!trash && thrown.length > 0 && <small>{thrown.length}</small>}</button>
              {trash && thrown.length > 0 && <button onClick={() => void emptyTrash()}><CloseIcon /><span>Empty the trash</span></button>}
            </div>
          </div>
        </Popover>
      )}
    </main>
  );
}
