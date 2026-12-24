import { useRef, useState, type ReactNode } from "react";
import { isPhone } from "../../device";
import {
  amountText, FALLBACK, findCategory, guessCategory, isSum, METHODS, money, readAmount, REPEATS, suggestions, symbolOf,
} from "../../expenses";
import { addDays, dayName, today } from "../../tasks";
import type { Book, Category, EntryFields, EntryRepeat, Kind, Method, Rule } from "../../types";
import {
  CalendarIcon, CheckIcon, CloseIcon, CoinsIcon, EraseIcon, MinusIcon, PlusIcon, RepeatIcon, SunIcon, SunriseIcon, TrashIcon,
} from "../Icons";
import { Popover, usePopover } from "../Popover";
import { DayPicker } from "../ui/DayPicker";
import { Options } from "../ui/Options";
import { CategoryForm } from "../ui/CategoryForm";
import { CategoryIcon } from "../ui/CategoryIcon";

const METHOD_KEY = "hisaab:paid-with";
const lastMethod = () => {
  const saved = localStorage.getItem(METHOD_KEY);
  return saved && saved in METHODS ? (saved as Method) : null;
};

/** A small button that shows a choice and opens its picker. */
function Choice({ icon, label, value, set, children }: {
  icon: ReactNode;
  label: string;
  value: string;
  set: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const picker = usePopover();
  return (
    <>
      <button type="button" className={set ? "choice set" : "choice"} aria-label={`${label}: ${value}`} {...picker.trigger}>{icon}<span>{value}</span></button>
      {picker.anchor && (
        <Popover anchor={picker.anchor} label={label} onClose={picker.close}>
          <div className="picker">{children(picker.close)}</div>
        </Popover>
      )}
    </>
  );
}

const KEYS = ["1", "2", "3", "erase", "4", "5", "6", "+", "7", "8", "9", "-", ".", "0", "00", "="];
const KEY_ICONS: Record<string, ReactNode> = { erase: <EraseIcon />, "+": <PlusIcon />, "-": <MinusIcon /> };
const KEY_NAMES: Record<string, string> = { erase: "Erase", "+": "Plus", "-": "Minus", "=": "Equals" };

/** What the amount becomes when a key of the number pad is pressed. */
function press(text: string, key: string) {
  if (key === "erase") return text.slice(0, -1);
  if (key === "=") {
    const total = readAmount(text);
    return total ? amountText(total) : text;
  }
  if (key === "+" || key === "-") return text ? text.replace(/[+-]$/, "") + key : text;
  const number = text.split(/[+-]/).at(-1)!;
  if (key === ".") return number.includes(".") ? text : `${text}${number ? "" : "0"}.`;
  if (/\.\d\d$/.test(number) || number.length > 10) return text;
  if (number === "0" || (!number && key === "00")) return text.slice(0, text.length - number.length) + (key === "00" ? "0" : key);
  return (text + key).replace(/(\.\d\d)\d$/, "$1");
}

export type Editing =
  | { type: "new"; /** Another one replaces what was filled in. */ key: number; start: Partial<EntryFields> & { repeat?: EntryRepeat | null } }
  | { type: "entry"; id: string; start: EntryFields }
  | { type: "rule"; id: string; start: Rule };

/** Adds or changes one entry, or something that repeats. */
export function EntryEditor({ editing, book, ruleName, onSave, onRemove, onOpenRule, onAddCategory, onClose }: {
  editing: Editing;
  book: Book;
  /** Set for an entry that was added by a rule. */
  ruleName?: string;
  onSave: (fields: EntryFields & { repeat: EntryRepeat | null }) => void;
  onRemove?: () => void;
  onOpenRule?: () => void;
  onAddCategory: (details: Omit<Category, "id" | "own">) => Promise<Category | undefined>;
  onClose: () => void;
}) {
  const start = editing.start;
  const isNew = editing.type === "new";
  const isRule = editing.type === "rule";
  const phone = isPhone();
  const [kind, setKind] = useState<Kind>(start.kind ?? "expense");
  const [amount, setAmount] = useState(start.amount ? amountText(start.amount) : "");
  const [category, setCategory] = useState(start.category ?? null);
  const [note, setNote] = useState(start.note ?? "");
  const [method, setMethod] = useState<Method | null>(isNew && start.method === undefined ? lastMethod() : start.method ?? null);
  const [day, setDay] = useState(start.day ?? today());
  const [repeat, setRepeat] = useState<EntryRepeat | null>("repeat" in start ? start.repeat ?? null : null);
  const field = useRef<HTMLInputElement>(null);
  const adding = usePopover();

  const total = readAmount(amount);
  const guessed = guessCategory(note, book, kind)?.id;
  const chosen = category ?? guessed ?? null;
  const categories = book.categories.filter((c) => c.kind === kind);
  const symbol = symbolOf(book.currency);
  const now = today();
  const ideas = isNew ? suggestions(book.habits, kind, note) : [];

  const turn = (next: Kind) => { setKind(next); if (next !== kind) setCategory(null); };
  const save = () => {
    if (!total) return field.current?.focus();
    if (method) localStorage.setItem(METHOD_KEY, method);
    onSave({ kind, amount: total, category: chosen ?? FALLBACK[kind], note: note.trim(), method, day, repeat });
  };

  return (
    <>
    <form className="editor money-editor" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="editor-title">
        <div className="segments" role="radiogroup" aria-label="Kind" onKeyDown={(e) => {
          if (!e.key.startsWith("Arrow")) return;
          e.preventDefault();
          turn(kind === "expense" ? "income" : "expense");
          e.currentTarget.querySelector<HTMLElement>('[aria-checked="false"]')?.focus(); // About to be the chosen one.
        }}>
          {(["expense", "income"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={k === kind} onClick={() => turn(k)}>{k === "expense" ? "Expense" : "Income"}</button>
          ))}
        </div>
        <button type="button" className="icon-button editor-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
      </div>

      <label className={`amount ${kind}`}>
        <span aria-hidden="true">{symbol}</span>
        <input ref={field} value={amount} data-focus autoFocus={!phone} inputMode={phone ? "none" : "decimal"} placeholder="0" aria-label="Amount"
          autoComplete="off" maxLength={40} style={{ width: `${Math.max(amount.length, 1) + 0.6}ch` }}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,+-]/g, ""))} />
      </label>
      <p className="amount-sum" aria-live="polite">{isSum(amount) && total ? `= ${money(total, book.currency)}` : ""}</p>

      {ideas.length > 0 && (
        <div className="ideas" aria-label="Things you add often">
          {ideas.map((h) => (
            <button key={h.note} type="button" onClick={() => {
              setNote(h.note); setCategory(h.category); if (h.method) setMethod(h.method);
              if (!amount) setAmount(amountText(h.amount));
            }}><CategoryIcon category={findCategory(book.categories, h.category)} />{h.note} <small>{money(h.amount, book.currency)}</small></button>
          ))}
        </div>
      )}

      <div className="category-grid" role="radiogroup" aria-label="Category">
        {categories.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={c.id === chosen} onClick={() => setCategory(c.id)}>
            <CategoryIcon category={c} /><span>{c.name}</span>
          </button>
        ))}
        <button type="button" className="new-category" {...adding.trigger}><span className="category-icon"><PlusIcon /></span><span>New</span></button>
      </div>
      <input className="note-input" value={note} maxLength={200} placeholder={kind === "expense" ? "What was it for?" : "Where is it from?"} aria-label="Note"
        enterKeyHint="done" onChange={(e) => setNote(e.target.value)} />

      <div className="choices">
        <Choice icon={<CalendarIcon />} label={isRule ? "Next on" : "Day"} value={isRule ? `Next: ${dayName(day)}` : dayName(day)} set>
          {(close) => {
            const pick = (d: string) => { setDay(d); close(); };
            return (
              <>
                {!isRule && <Options label="Day" value={day} onPick={pick} options={[
                  { value: now, label: "Today", icon: <SunIcon /> }, { value: addDays(now, -1), label: "Yesterday", icon: <SunriseIcon /> },
                ]} />}
                <DayPicker value={day} min={isRule ? now : undefined} max={isRule ? undefined : now} onPick={pick} />
              </>
            );
          }}
        </Choice>
        <Choice icon={<CoinsIcon />} label={kind === "expense" ? "Paid with" : "Received by"} value={method ? METHODS[method] : kind === "expense" ? "Paid with" : "Received by"} set={!!method}>
          {(close) => (
            <Options<Method | null> label="Paid with" value={method} onPick={(m) => { setMethod(m); close(); }}
              options={[...Object.entries(METHODS).map(([value, label]) => ({ value: value as Method, label })), { value: null, label: "Not set" }]} />
          )}
        </Choice>
        {(isNew || isRule) && (
          <Choice icon={<RepeatIcon />} label="Repeat" value={repeat ? REPEATS[repeat] : "Repeat"} set={!!repeat}>
            {(close) => (
              <Options<EntryRepeat | null> label="Repeat" value={repeat} onPick={(r) => { setRepeat(r); close(); }}
                options={[...(isRule ? [] : [{ value: null, label: "Never" }]),
                  ...Object.entries(REPEATS).map(([value, label]) => ({ value: value as EntryRepeat, label }))]} />
            )}
          </Choice>
        )}
      </div>
      {isNew && repeat && <p className="money-hint">It will be added by itself from now on. You can stop it under Repeating.</p>}
      {ruleName && <p className="money-hint">Added by itself: {ruleName.toLowerCase()}. <button type="button" onClick={onOpenRule}>Change what repeats</button></p>}

      {phone && (
        <div className="keypad" role="group" aria-label="Number pad">
          {KEYS.map((key) => (
            <button key={key} type="button" aria-label={KEY_NAMES[key]} className={/\d|\./.test(key) ? "" : "sign"}
              onClick={() => setAmount((text) => press(text, key))}>{KEY_ICONS[key] ?? key}</button>
          ))}
        </div>
      )}
      <div className="editor-actions">
        {onRemove && (
          <button type="button" className="delete" onClick={onRemove} aria-label={isRule ? "Stop repeating" : "Delete entry"} title={isRule ? "Stop repeating" : "Delete entry"}><TrashIcon /></button>
        )}
        <button type="submit" className="primary-button" disabled={!total}>
          {isNew ? <PlusIcon /> : <CheckIcon />}{isNew ? `Add ${kind}` : "Save"}
        </button>
      </div>
    </form>
      {/* Not inside the form: browsers keep what a form within a form sends to themselves, and the page would load again. */}
      {adding.anchor && (
        <Popover anchor={adding.anchor} label="New category" onClose={adding.close}>
          <CategoryForm start={{ kind, name: "", icon: "star", colour: "blue" }} onSave={async (details) => {
            adding.close();
            const added = await onAddCategory(details);
            if (added) setCategory(added.id);
          }} />
        </Popover>
      )}
    </>
  );
}
