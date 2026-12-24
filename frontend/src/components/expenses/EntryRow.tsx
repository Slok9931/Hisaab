import { findCategory, METHODS, money, titleOf } from "../../expenses";
import { dayName } from "../../tasks";
import type { Book, Entry } from "../../types";
import { RepeatIcon } from "../Icons";
import { CategoryIcon } from "../ui/CategoryIcon";

export function EntryRow({ entry, book, active = false, showDay = false, onOpen }: {
  entry: Entry;
  book: Pick<Book, "categories" | "currency">;
  active?: boolean;
  showDay?: boolean;
  onOpen: (entry: Entry) => void;
}) {
  const category = findCategory(book.categories, entry.category);
  const details = [showDay && dayName(entry.day), entry.note && category.name, entry.method && METHODS[entry.method]].filter(Boolean);
  return (
    <li>
      <button className={active ? "entry active" : "entry"} onClick={() => onOpen(entry)}>
        <CategoryIcon category={category} />
        <span className="entry-text">
          <strong>{titleOf(entry, book.categories)}</strong>
          <small>{details.join(" · ")}{entry.rule_id && <><RepeatIcon /><span className="sr-only">Repeats</span></>}</small>
        </span>
        <span className={`entry-amount ${entry.kind}`}>{entry.kind === "income" && "+"}{money(entry.amount, book.currency)}</span>
      </button>
    </li>
  );
}
