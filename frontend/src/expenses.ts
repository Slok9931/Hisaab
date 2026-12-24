import { addDays, toDate, today, toDay, weekdayOf } from "./tasks";
import type { Book, Category, Entry, EntryFields, EntryRepeat, Habit, Kind, Method, MonthTotal, Rule } from "./types";

/** The budget for everything together. */
export const ALL = "all";
export const FALLBACK: Record<Kind, string> = { expense: "other", income: "other-in" };
export const METHODS: Record<Method, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" };
export const REPEATS: Record<EntryRepeat, string> = { weekly: "Every week", monthly: "Every month", yearly: "Every year" };
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "AUD", "BDT", "CAD", "JPY", "LKR", "NPR", "SGD"];
export const currencyName = (code: string) =>
  new Intl.DisplayNames([], { type: "currency" }).of(code) ?? code;

// Money, in hundredths

/** Groups digits as customary for the currency: ₹1,50,000 but $150,000. */
const localeFor = (currency: string) => (["INR", "NPR", "BDT", "LKR"].includes(currency) ? "en-IN" : undefined);

export function money(amount: number, currency: string, style: "full" | "short" = "full") {
  const whole = amount % 100 === 0;
  return new Intl.NumberFormat(localeFor(currency), {
    style: "currency", currency, currencyDisplay: "narrowSymbol",
    ...(style === "short"
      ? { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }
      : currency !== "JPY" && { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }),
  }).format(amount / 100);
}

export const symbolOf = (currency: string) =>
  new Intl.NumberFormat(localeFor(currency), { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0).find((part) => part.type === "currency")!.value;

const MAX_AMOUNT = 10 ** 13;
/** Reads "1,250.50", and also a sum such as "120+45-10". Null if it isn't an amount. */
export function readAmount(text: string) {
  const clean = text.replace(/[\s,]/g, "").replace(/[+-]+$/, "");
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})([+-](\d+\.?\d{0,2}|\.\d{1,2}))*$/.test(clean)) return null;
  const total = (clean.match(/[+-]?[\d.]+/g) ?? []).reduce((sum, part) => sum + Math.round(Number(part) * 100), 0);
  return total > 0 && total <= MAX_AMOUNT ? total : null;
}
export const isSum = (text: string) => /\d\s*[+-]\s*[\d.]/.test(text);
export const amountText = (amount: number) => (amount % 100 ? (amount / 100).toFixed(2) : String(amount / 100));

// Months are "2026-12"

export const thisMonth = () => today().slice(0, 7);
export function moveMonth(month: string, by: number) {
  const first = toDate(`${month}-01`);
  return toDay(new Date(first.getFullYear(), first.getMonth() + by, 1)).slice(0, 7);
}
export const monthName = (month: string, style: "long" | "short" = "long") =>
  toDate(`${month}-01`).toLocaleDateString([], style === "short"
    ? { month: "short" }
    : { month: "long", year: month.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" });
export function daysIn(month: string) {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number, 0).getDate();
}

// Sums

export const sum = (items: { amount: number }[]) => items.reduce((total, item) => total + item.amount, 0);
export const spentIn = (entries: Entry[]) => entries.filter((e) => e.kind === "expense");
export const totalSpent = (total: MonthTotal) => Object.values(total.spent).reduce((a, b) => a + b, 0);

export function byCategory(entries: Entry[]) {
  const totals = new Map<string, number>();
  for (const { category, amount } of entries) totals.set(category, (totals.get(category) ?? 0) + amount);
  return [...totals].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

/** The total so far at the end of each day, from the 1st. */
export function runningTotal(items: { day: string; amount: number }[], days: number) {
  const perDay = new Array<number>(days).fill(0);
  for (const { day, amount } of items) {
    const index = Number(day.slice(8)) - 1;
    if (index < days) perDay[index] += amount;
  }
  let total = 0;
  return perDay.map((amount) => (total += amount));
}

/** The year with this month's own entries, which may have changed since. */
export function freshTrend(book: Book): MonthTotal[] {
  const spent = Object.fromEntries(byCategory(spentIn(book.entries)).map((t) => [t.category, t.amount]));
  const income = sum(book.entries.filter((e) => e.kind === "income"));
  return book.trend.map((t) => (t.month === book.month ? { month: t.month, income, spent } : t));
}

const PER_MONTH: Record<EntryRepeat, number> = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };
export const perMonth = (rules: Rule[]) =>
  Math.round(rules.reduce((total, rule) => total + rule.amount * PER_MONTH[rule.repeat], 0) / 100) * 100;

export const findCategory = (categories: Category[], id: string) =>
  categories.find((c) => c.id === id) ?? categories.find((c) => c.id === "other")!;
export const titleOf = (entry: Pick<EntryFields, "note" | "category">, categories: Category[]) =>
  entry.note || findCategory(categories, entry.category).name;

/** What a budget says after adding this, if it is nearly or fully used. */
export function budgetWarning(book: Book, added: EntryFields) {
  if (added.kind !== "expense" || added.day.slice(0, 7) !== book.month) return null;
  const spent = spentIn(book.entries);
  for (const id of [added.category, ALL]) {
    const budget = book.budgets[id];
    if (!budget) continue;
    const before = sum(id === ALL ? spent : spent.filter((e) => e.category === id));
    const after = before + added.amount;
    const name = id === ALL ? "Your budget" : `The ${findCategory(book.categories, id).name} budget`;
    if (after > budget) return `${name} is over by ${money(after - budget, book.currency)}`;
    if (after >= budget * 0.8 && before < budget * 0.8) return `${name} is ${Math.round((after / budget) * 100)}% used`;
  }
  return null;
}

// Guessing, so that adding something takes one line

const WORDS: Record<string, string> = {
  food: "lunch dinner breakfast brunch snack snacks tea chai coffee cafe juice pizza burger biryani dosa thali momos swiggy zomato restaurant food meal icecream dominos mcdonalds kfc starbucks",
  groceries: "grocery groceries vegetables veggies sabzi fruit fruits milk bread eggs rice atta dal blinkit zepto instamart bigbasket dmart supermarket kirana ration",
  transport: "uber ola rapido auto taxi cab bus metro train petrol diesel fuel parking toll fastag rickshaw",
  shopping: "amazon flipkart myntra ajio meesho clothes shirt shoes jeans dress laptop headphones",
  bills: "electricity water gas internet wifi broadband recharge mobile phone jio airtel vi bill dth insurance emi netflix spotify hotstar prime subscription",
  home: "rent maid cook furniture plumber electrician repair society maintenance deposit",
  health: "medicine medicines doctor hospital pharmacy dentist clinic checkup gym test",
  fun: "movie movies cinema pvr game games concert party bowling cricket match",
  travel: "flight flights hotel trip airbnb makemytrip visa irctc goibibo holiday",
  education: "course courses fees tuition book books udemy school college exam stationery",
  personal: "haircut salon spa barber laundry parlour cosmetics",
  gifts: "gift gifts donation charity birthday wedding",
  salary: "salary paycheck stipend wages",
  business: "freelance client invoice",
  invest: "dividend interest",
  refund: "refund cashback reimbursement",
};
const KEYWORDS = new Map(Object.entries(WORDS).flatMap(([id, words]) => words.split(" ").map((w) => [w, id] as const)));

/** The category this is probably in: as you filed it before, or else by its words. */
export function guessCategory(note: string, { categories, habits }: Pick<Book, "categories" | "habits">, kind?: Kind) {
  const fits = (id: string) => categories.find((c) => c.id === id && (!kind || c.kind === kind));
  const text = note.trim().toLowerCase();
  if (!text) return null;
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const known = habits.find((h) => h.note.toLowerCase() === text && fits(h.category));
  if (known) return fits(known.category)!;
  const named = categories.find((c) => (!kind || c.kind === kind) && c.own && text.includes(c.name.toLowerCase()));
  if (named) return named;
  for (const word of words) {
    const found = KEYWORDS.get(word);
    if (found && fits(found)) return fits(found)!;
  }
  const similar = habits.find((h) => fits(h.category) && h.note.toLowerCase().split(/\s+/).some((w) => w.length > 3 && words.includes(w)));
  return similar ? fits(similar.category)! : null;
}

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const PAID: Record<string, Method> = {
  cash: "cash", upi: "upi", gpay: "upi", phonepe: "upi", paytm: "upi", card: "card", bank: "bank",
};

/** Understands "250 lunch yesterday by card". Null without an amount. */
export function readLine(line: string, book: Pick<Book, "categories" | "habits">): EntryFields | null {
  let text = ` ${line.trim()} `;
  const found = text.match(/\s(\+?)(?:₹|rs\.?|inr|[$€£])?\s*(\d[\d,]*(?:\.\d{1,2})?(?:[+-]\d+(?:\.\d{1,2})?)*)(k?)(?=\s)/i);
  const read = found && readAmount(found[2]);
  if (!found || !read) return null;
  const amount = found[3] ? read * 1000 : read;
  if (amount > MAX_AMOUNT) return null;
  text = text.replace(found[0], " ");

  let day = today();
  const take = (pattern: RegExp) => {
    const match = text.match(pattern);
    if (match) text = text.replace(match[0], " ");
    return match;
  };
  if (take(/\syesterday(?=\s)/i)) day = addDays(day, -1);
  else if (!take(/\stoday(?=\s)/i)) {
    const weekday = take(new RegExp(`\\s(?:on |last )?(${WEEKDAYS.join("|")})(?=\\s)`, "i"));
    if (weekday) day = addDays(day, -((weekdayOf(day) - WEEKDAYS.indexOf(weekday[1].toLowerCase()) + 7) % 7 || 7));
  }
  const paid = take(/\s(?:by|via|with|in) (cash|upi|gpay|phonepe|paytm|card|bank)(?=\s)/i) ?? take(/\s(cash|upi|gpay)(?=\s*$)/i);
  const rest = text.trim().replace(/\s+/g, " ").replace(/^(?:for|on) /i, "").slice(0, 200);
  const note = rest.charAt(0).toUpperCase() + rest.slice(1);
  const category = guessCategory(note, book, found[1] ? "income" : undefined);
  const kind = found[1] ? "income" : category?.kind ?? "expense";
  return {
    kind, amount, note, day, category: category?.id ?? FALLBACK[kind],
    method: paid ? PAID[paid[1].toLowerCase()] : null,
  };
}

/** Things you add often, that match what you have typed so far. */
export function suggestions(habits: Habit[], kind: Kind, note: string) {
  const text = note.trim().toLowerCase();
  return habits.filter((h) => h.kind === kind && h.note.toLowerCase() !== text && h.note.toLowerCase().includes(text)).slice(0, 8);
}
