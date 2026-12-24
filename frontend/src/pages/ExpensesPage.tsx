import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorMessage, EXPORT_URL } from "../api";
import { Budgets } from "../components/expenses/Budgets";
import { CategoryForm } from "../components/ui/CategoryForm";
import { CategoryIcon } from "../components/ui/CategoryIcon";
import { EntryEditor, type Editing } from "../components/expenses/EntryEditor";
import { EntryRow } from "../components/expenses/EntryRow";
import { Card, Donut, MonthBars, Overview, Shares } from "../components/expenses/Overview";
import {
  BackIcon, CloseIcon, CoinsIcon, DoneIcon, DownloadIcon, ForwardIcon, ListIcon, MoreIcon, OptionsIcon, PieIcon, PlusIcon,
  RepeatIcon, RetryIcon, SearchIcon, TagIcon, TargetIcon, TrendIcon, UndoIcon, WalletIcon,
} from "../components/Icons";
import { Popover, Sheet, usePopover } from "../components/Popover";
import { Banner } from "../components/ui/Banner";
import { Columns, Split } from "../components/ui/Columns";
import { useConfirm } from "../components/ui/Confirm";
import { Options } from "../components/ui/Options";
import { isPhone } from "../device";
import {
  budgetWarning, CURRENCIES, currencyName, findCategory, freshTrend, money, monthName, moveMonth, perMonth, readLine,
  REPEATS, sum, symbolOf, thisMonth, titleOf, totalSpent,
} from "../expenses";
import { useExpenses } from "../hooks/useExpenses";
import { useRoomy } from "../hooks/useRoomy";
import { addDays, dayName, today } from "../tasks";
import type { Category, CategoryDetails, Entry, EntryFields, EntryRepeat, Kind, MonthTotal, Rule } from "../types";

const VIEWS = {
  overview: { name: "Overview", icon: <PieIcon /> },
  entries: { name: "Entries", icon: <ListIcon /> },
  budgets: { name: "Budgets", icon: <TargetIcon /> },
  repeating: { name: "Repeating", icon: <RepeatIcon /> },
};
type View = keyof typeof VIEWS;
const VIEW_KEY = "hisaab:expenses-view";
const TOAST_MS = 6000;
const SEARCH_MS = 300;

const savedView = () => {
  const saved = sessionStorage.getItem(VIEW_KEY);
  return saved && saved in VIEWS ? (saved as View) : "overview";
};

/** Your own categories, and adding another one. */
function CategoryManager({ categories, onSave, onRemove }: {
  categories: Category[];
  onSave: (id: string | null, details: CategoryDetails) => void;
  onRemove: (category: Category) => void;
}) {
  const [open, setOpen] = useState<Category | Kind | null>(null);
  if (open) {
    const own = typeof open === "object" ? open : null;
    const start = own ?? { kind: open as Kind, name: "", icon: "star", colour: "blue" };
    return <CategoryForm start={{ kind: start.kind, name: start.name, icon: start.icon, colour: start.colour }}
      onSave={(details) => onSave(own?.id ?? null, details)} onRemove={own ? () => onRemove(own) : undefined} />;
  }
  const own = categories.filter((c) => c.own);
  return (
    <div className="menu-items plain-menu categories-menu">
      <span className="menu-title">{own.length ? "Your own categories" : "Add your own to the ones Hisaab has"}</span>
      {own.map((c) => <button key={c.id} onClick={() => setOpen(c)}><CategoryIcon category={c} /> {c.name}</button>)}
      <button onClick={() => setOpen("expense")}><PlusIcon /> New expense category</button>
      <button onClick={() => setOpen("income")}><PlusIcon /> New income category</button>
    </div>
  );
}

export function ExpensesPage({ onSignedOut }: { onSignedOut: () => void }) {
  const [month, setMonth] = useState(thisMonth);
  const { book, loading, error, setError, load, save, add, change, remove } = useExpenses(month, onSignedOut);
  const [view, setView] = useState<View>(savedView);
  const [kind, setKind] = useState<Kind | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [found, setFound] = useState<Entry[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [line, setLine] = useState("");
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const settings = usePopover();
  const [setting, setSetting] = useState<"menu" | "currency" | "categories">("menu");
  const filter = usePopover();
  const confirm = useConfirm();
  const phone = isPhone();
  const scroll = useRef<HTMLDivElement>(null);
  const roomy = useRoomy(scroll);

  useEffect(() => sessionStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [view, category]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // Searches everything, not only this month. Again after a change, as `book` is then new.
  const words = query?.trim() ?? "";
  useEffect(() => {
    if (!words) return setFound(null);
    let old = false;
    const timer = setTimeout(() => {
      api.expenses.search(words).then((entries) => { if (!old) setFound(entries); }, (cause) => { if (!old) setError(errorMessage(cause)); });
    }, SEARCH_MS);
    return () => { old = true; clearTimeout(timer); };
  }, [words, book, setError]);

  const show = (next: View) => { setView(next); setCategory(null); setKind(null); };
  const showCategory = useCallback((id: string) => { setView("entries"); setKind(null); setCategory(id); }, []);
  const openEntry = useCallback(({ id, rule_id: _rule, created_at: _created, ...start }: Entry) => {
    if (!id.startsWith("new-")) setEditing({ type: "entry", id, start }); // Otherwise it is still being saved.
  }, []);
  const openRule = useCallback((rule: Rule) => setEditing({ type: "rule", id: rule.id, start: rule }), []);
  const close = () => setEditing(null);

  const addEntry = async (fields: EntryFields & { repeat?: EntryRepeat | null }) => {
    const warning = book && budgetWarning(book, fields);
    const added = await add(fields);
    if (!added || !book) return false;
    const where = fields.day.slice(0, 7) === month ? "" : ` to ${monthName(fields.day.slice(0, 7))}`;
    setToast({
      text: warning ?? `Added ${money(fields.amount, book.currency)}${where}`,
      // Taking back something that repeats would leave the repeating part.
      undo: fields.repeat ? undefined : () => void remove(added.result.id),
    });
    return true;
  };
  const removeEntry = (entry: Entry) => {
    if (!book) return;
    close();
    const { id, created_at: _created, ...fields } = entry;
    // At once, as the server can take a while. Undoing waits for its turn after the deletion.
    const deleted = { text: `Deleted ${titleOf(entry, book.categories)}, ${money(entry.amount, book.currency)}`, undo: () => void add(fields) };
    setToast(deleted);
    void remove(id).then((done) => { if (!done) setToast((now) => (now === deleted ? null : now)); });
  };
  const removeRule = async (rule: Rule) => {
    const text = "It won't be added again. What it has added so far is kept.";
    if (!book || !(await confirm({ title: `Stop “${titleOf(rule, book.categories)}”?`, text, action: "Stop", icon: <RepeatIcon /> }))) return;
    close();
    void save(() => api.expenses.removeRule(rule.id), (b) => ({ ...b, rules: b.rules.filter((r) => r.id !== rule.id) }));
  };
  const saveCategory = (id: string | null, details: CategoryDetails) =>
    save(() => (id ? api.expenses.changeCategory(id, details) : api.expenses.addCategory(details)));
  const removeCategory = async (c: Category) => {
    settings.close();
    if (!(await confirm({ title: `Delete “${c.name}”?`, text: "What is in it moves to Other.", action: "Delete" }))) return;
    if (category === c.id) setCategory(null);
    void save(() => api.expenses.removeCategory(c.id));
  };
  const setBudget = (id: string, amount: number | null) =>
    void save(() => api.expenses.setBudget(id, amount), (b) => {
      const { [id]: _old, ...others } = b.budgets;
      return { ...b, budgets: amount ? { ...others, [id]: amount } : others };
    });

  const saveEditing = (fields: EntryFields & { repeat: EntryRepeat | null }) => {
    if (!editing) return;
    close();
    const { repeat, ...entry } = fields;
    if (editing.type === "new") void addEntry(fields);
    else if (editing.type === "entry") void change(editing.id, entry);
    else {
      const rule = { ...entry, repeat: repeat! };
      void save(() => api.expenses.changeRule(editing.id, rule), (b) => ({ ...b, rules: b.rules.map((r) => (r.id === editing.id ? { ...r, ...rule } : r)) }));
    }
  };

  const read = book && line.trim() ? readLine(line, book) : null;
  const addLine = async () => {
    if (!read) return;
    const typed = line;
    setLine("");
    if (!(await addEntry(read))) setLine(typed);
  };
  const opened = useRef(0);
  /** A new one goes into the month you are looking at. */
  const firstDay = () => (month === thisMonth() ? today() : month < thisMonth() ? addDays(`${moveMonth(month, 1)}-01`, -1) : today());
  /** And is of the kind and category you are looking at. */
  const startNew = (start: Partial<EntryFields> & { repeat?: EntryRepeat | null } = {}) =>
    setEditing({ type: "new", key: ++opened.current, start: { day: firstDay(), ...(kind && { kind }), ...(category && book ? { category, kind: findCategory(book.categories, category).kind } : {}), ...start } });

  const trend = useMemo(() => book && freshTrend(book), [book]);
  const chosen = book && category ? findCategory(book.categories, category) : null;
  // What the chart above the entries shows. By month, income is only known in all.
  const colour = chosen?.colour;
  const charted = useMemo(() => {
    if (category) return chosen?.kind === "expense" ? { name: "spent", colour: `c-${colour}`, measure: (t: MonthTotal) => t.spent[category] ?? 0 } : null;
    if (kind === "income") return { name: "received", colour: "c-blue", measure: (t: MonthTotal) => t.income };
    return kind && { name: "spent", colour: "c-orange", measure: totalSpent };
  }, [category, kind, chosen?.kind, colour]);
  const editingId = editing && editing.type !== "new" ? editing.id : null;

  const byDay = (entries: Entry[]) => {
    const days = new Map<string, Entry[]>();
    for (const entry of entries) days.set(entry.day, [...(days.get(entry.day) ?? []), entry]);
    return [...days].map(([day, items]) => {
      const spent = sum(items.filter((e) => e.kind === "expense"));
      return (
        <section key={day} className="group">
          <div className="group-heading"><h2>{dayName(day)}</h2>{spent > 0 && <span className="day-total">{money(spent, book!.currency)}</span>}</div>
          <ul className="entries boxed">{items.map((e) => <EntryRow key={e.id} entry={e} book={book!} active={e.id === editingId} onOpen={openEntry} />)}</ul>
        </section>
      );
    });
  };
  const empty = (title: string, text: string, icon: ReactNode) => (
    <div className="empty-tasks"><span>{icon}</span><h2>{title}</h2><p>{text}</p></div>
  );

  const content = (): ReactNode => {
    if (!book || !trend) return !error && <div className="skeleton" role="status" aria-label="Loading your expenses"><i /><i /><i /></div>;
    if (query !== null) {
      if (!words) return empty("Search everything", "By note, category or amount, in all months.", <SearchIcon />);
      if (!found) return <div className="skeleton" role="status" aria-label="Searching"><i /><i /></div>;
      if (!found.length) return empty("Nothing found", "Try another word.", <SearchIcon />);
      const spent = sum(found.filter((e) => e.kind === "expense"));
      return <><p className="money-heading">{found.length === 1 ? "1 entry" : `${found.length} entries`}{spent > 0 && `, ${money(spent, book.currency)} spent`}</p><Columns roomy={roomy}>{byDay(found)}</Columns></>;
    }
    if (view === "budgets") return <Budgets book={book} roomy={roomy} onSave={setBudget} />;
    if (view === "repeating") {
      const expenses = book.rules.filter((r) => r.kind === "expense");
      const out = perMonth(expenses);
      const into = perMonth(book.rules.filter((r) => r.kind === "income"));
      const totals = [...new Set(expenses.map((r) => r.category))]
        .map((id) => ({ category: id, amount: perMonth(expenses.filter((r) => r.category === id)) })).sort((a, b) => b.amount - a.amount);
      const side = roomy && book.rules.length > 0 && (
        <Card className="summary" title="In a usual month" icon={<RepeatIcon />}>
          <p className="hero">{money(out, book.currency)}</p>
          <p className="compare">goes out by itself</p>
          {into > 0 && (
            <dl>
              <div><dt>Comes in</dt><dd>{money(into, book.currency)}</dd></div>
              <div><dt>{into >= out ? "Left over" : "Missing"}</dt><dd className={into < out ? "over" : ""}>{money(Math.abs(into - out), book.currency)}</dd></div>
            </dl>
          )}
          {totals.length > 0 && <div className="by-category"><Shares totals={totals} book={book} onCategory={showCategory} /></div>}
          {book.rules.some((r) => r.repeat !== "monthly") && <p className="card-note">What repeats every week or year counts for its part of a month.</p>}
        </Card>
      );
      return (
        <Split side={side}><div className="repeating">
          {!side && expenses.length > 0 && <p className="repeating-total"><strong>{money(out, book.currency)}</strong> a month for what repeats</p>}
          {book.rules.length ? (
            <ul className="entries boxed">
              {book.rules.map((rule) => (
                <li key={rule.id}>
                  <button className={rule.id === editingId ? "entry active" : "entry"} onClick={() => openRule(rule)}>
                    <CategoryIcon category={findCategory(book.categories, rule.category)} />
                    <span className="entry-text"><strong>{titleOf(rule, book.categories)}</strong><small>{REPEATS[rule.repeat]} · Next: {dayName(rule.day)}</small></span>
                    <span className={`entry-amount ${rule.kind}`}>{rule.kind === "income" && "+"}{money(rule.amount, book.currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : empty("Nothing repeats yet", "Rent, subscriptions or your salary can add themselves on their day.", <RepeatIcon />)}
          <button className="add-section" onClick={() => startNew({ repeat: "monthly" })}><PlusIcon /> Add something that repeats</button>
        </div></Split>
      );
    }
    if (view === "entries") {
      const shown = book.entries.filter((e) => (!kind || e.kind === kind) && (!category || e.category === category));
      const total = sum(shown);
      const chart = charted && (
        <section className="money-card">
          <header><h2>{chosen ? <><CategoryIcon category={chosen} />{chosen.name}</> : <><TrendIcon />{kind === "income" ? "Received" : "Spent"}</>}</h2><strong>{money(total, book.currency)}</strong></header>
          <MonthBars trend={trend} month={book.month} currency={book.currency} only={charted} onMonth={setMonth} />
        </section>
      );
      const sideKind = kind ?? chosen?.kind ?? (book.entries.some((e) => e.kind === "expense") ? "expense" : "income");
      const parts = roomy && book.entries.some((e) => e.kind === sideKind) && (
        <Card title={sideKind === "income" ? "Where it came from" : "Where it went"} icon={<PieIcon />}>
          <Donut book={book} kind={sideKind} onCategory={setCategory} />
        </Card>
      );
      return (
        <Split side={roomy && (chart || parts) && <>{chart}{parts}</>}>
          <div className="filters">
            <div className="segments" role="radiogroup" aria-label="Show">
              {([[null, "All"], ["expense", "Spent"], ["income", "Received"]] as const).map(([k, name]) => (
                <button key={name} role="radio" aria-checked={k === kind} onClick={() => { setKind(k); if (chosen && k && chosen.kind !== k) setCategory(null); }}>{name}</button>
              ))}
            </div>
            <button className={chosen ? "choice set" : "choice"} {...filter.trigger}><TagIcon /><span>{chosen?.name ?? "Category"}</span></button>
            {chosen && <button className="icon-button" onClick={() => setCategory(null)} aria-label="All categories"><CloseIcon /></button>}
          </div>
          {!roomy && chart}
          {shown.length ? byDay(shown) : empty(`Nothing in ${monthName(book.month)}`, "What you add appears here, day by day.", <ListIcon />)}
        </Split>
      );
    }
    const nothing = !book.entries.length && !book.previous.length && !book.rules.length && trend.every((t) => !t.income && !Object.keys(t.spent).length);
    if (nothing) {
      return (
        <div className="welcome">
          {empty("Where does your money go?", phone ? "Add what you spend, and this page shows you." : "Type what you spent above, such as “250 lunch”, and this page shows you.", <WalletIcon />)}
          <button className="pill" onClick={() => startNew()}>Add your first expense</button>
        </div>
      );
    }
    return <Overview book={book} onEntry={openEntry} onRule={openRule} onCategory={showCategory} onMonth={setMonth} onView={show} />;
  };

  const editedEntry = editing?.type === "entry" ? book?.entries.concat(found ?? []).find((e) => e.id === editing.id) : undefined;
  const rule = book?.rules.find((r) => r.id === (editing?.type === "rule" ? editing.id : editedEntry?.rule_id));
  const editor = editing && book && (
    <EntryEditor key={editing.type === "new" ? editing.key : editing.id} editing={editing} book={book} onClose={close} onSave={saveEditing}
      ruleName={editing.type === "entry" && rule ? REPEATS[rule.repeat] : undefined} onOpenRule={() => rule && openRule(rule)}
      onRemove={editing.type === "entry" ? editedEntry && (() => removeEntry(editedEntry)) : editing.type === "rule" && rule ? () => void removeRule(rule) : undefined}
      onAddCategory={async (details) => (await save(() => api.expenses.addCategory(details)))?.result} />
  );
  const editorName = !editing ? "" : editing.type === "new" ? "New entry" : editing.type === "rule" ? "Edit what repeats" : "Edit entry";
  const canPreview = view !== "repeating" && query === null;

  return (
    <main className={editor && !phone ? "tasks expenses with-editor" : "tasks expenses"}>
      <div className="tasks-main">
        <header className="tasks-header">
          <div><h1>{query !== null ? "Search" : "Expenses"}</h1></div>
          {canPreview && (
            <div className="month-bar">
              <button className="icon-button" onClick={() => setMonth(moveMonth(month, -1))} disabled={month <= "2000-02"} aria-label="Previous month"><BackIcon /></button>
              <button className="month-name" onClick={() => setMonth(thisMonth())} title="Go to this month" aria-live="polite">{monthName(month)}</button>
              <button className="icon-button" onClick={() => setMonth(moveMonth(month, 1))} disabled={month >= thisMonth()} aria-label="Next month"><ForwardIcon /></button>
            </div>
          )}
          <div className="header-tools">
            <button className="icon-button" aria-label={query === null ? "Search expenses" : "Close search"} onClick={() => setQuery(query === null ? "" : null)}>
              {query === null ? <SearchIcon /> : <CloseIcon />}
            </button>
            <button className="icon-button" {...settings.trigger} onClick={(e) => { setSetting("menu"); settings.trigger.onClick(e); }} aria-label="Expense settings"><MoreIcon /></button>
          </div>
        </header>
        {query !== null ? (
          <div className="task-search">
            <SearchIcon />
            <input type="search" autoFocus value={query} maxLength={100} placeholder="Search expenses" aria-label="Search expenses"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery(null)} />
          </div>
        ) : (
          <div className="views" role="tablist" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={v === view} aria-label={VIEWS[v].name} title={VIEWS[v].name} onClick={() => show(v)}>{VIEWS[v].icon}<span>{VIEWS[v].name}</span></button>
            ))}
          </div>
        )}
        {error && (
          <Banner error action={book
            ? { label: "Dismiss", icon: <CloseIcon />, run: () => setError(null) }
            : { label: "Try again", icon: <RetryIcon />, run: () => void load() }}>{error}</Banner>
        )}
        <div className="tasks-scroll" ref={scroll}>
          <div className={loading && book ? "tasks-inner loading" : "tasks-inner"}>
            {!phone && book && query === null && (view === "overview" || view === "entries") && (
              <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void addLine(); }}>
                <PlusIcon />
                <input value={line} maxLength={250} placeholder="Add an expense, such as “250 lunch yesterday by card”" aria-label="Add an expense" onChange={(e) => setLine(e.target.value)} />
                {read ? (
                  <span className="read" aria-live="polite">
                    <CategoryIcon category={findCategory(book.categories, read.category)} />
                    <b>{read.kind === "income" && "+"}{money(read.amount, book.currency)}</b>
                    <span>{findCategory(book.categories, read.category).name}{read.day !== today() && `, ${dayName(read.day)}`}</span>
                  </span>
                ) : line.trim() && <span className="read">Start with the amount in {symbolOf(book.currency)}</span>}
                <button type="button" className="icon-button" aria-label="More options" title="More options"
                  onClick={() => {
                    if (!line.trim() && editing?.type === "new") return; // Keeps what is filled in already.
                    startNew(read ?? { note: line.trim() });
                    setLine("");
                  }}><OptionsIcon /></button>
                {read && <button type="submit" className="pill">Add</button>}
              </form>
            )}
            {content()}
          </div>
        </div>
        {phone && book && query === null && (
          <button className="add-button" onClick={() => startNew(view === "repeating" ? { repeat: "monthly" } : {})} aria-label="Add an expense"><PlusIcon /></button>
        )}
        {toast && (
          <div className="toast" role="status">
            <DoneIcon /> {toast.text}
            {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}><UndoIcon /> Undo</button>}
          </div>
        )}
      </div>
      {editor && (phone
        ? <Sheet key={editingId ?? "new"} label={editorName} onClose={close}>{editor}</Sheet>
        : <aside className="editor-panel" aria-label={editorName} onKeyDown={(e) => {
            if (e.key === "Escape" && !document.querySelector(":popover-open, dialog[open]")) close();
          }}>{editor}</aside>)}
      {filter.anchor && book && (
        <Popover anchor={filter.anchor} label="Category" onClose={filter.close}>
          <div className="picker category-options">
            <Options<string | null> label="Category" value={category} onPick={(id) => { setCategory(id); filter.close(); }}
              options={[{ value: null, label: "All categories", icon: <TagIcon /> }, ...book.categories.filter((c) => !kind || c.kind === kind)
                .map((c) => ({ value: c.id, label: c.kind === "income" && !c.own ? `${c.name} (income)` : c.name, icon: <CategoryIcon category={c} /> }))]} />
          </div>
        </Popover>
      )}
      {settings.anchor && book && (
        <Popover anchor={settings.anchor} label="Expense settings" onClose={settings.close}>
          {setting === "currency" ? (
            <div className="picker category-options">
              <Options label="Currency" value={book.currency} options={CURRENCIES.map((c) => ({ value: c, label: currencyName(c), hint: symbolOf(c) }))}
                onPick={(currency) => { settings.close(); void save(() => api.expenses.setCurrency(currency), (b) => ({ ...b, currency })); }} />
            </div>
          ) : setting === "categories" ? (
            <CategoryManager categories={book.categories} onRemove={(c) => void removeCategory(c)} onSave={(id, details) => { settings.close(); void saveCategory(id, details); }} />
          ) : (
            <div className="menu-items plain-menu">
              <button onClick={() => setSetting("categories")}><TagIcon /> Your categories</button>
              <button onClick={() => setSetting("currency")}><CoinsIcon /> Currency: {book.currency}</button>
              <a href={EXPORT_URL} download onClick={settings.close}><DownloadIcon /> Download as a spreadsheet</a>
            </div>
          )}
        </Popover>
      )}
    </main>
  );
}
