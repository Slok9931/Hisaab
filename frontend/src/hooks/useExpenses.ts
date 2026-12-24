import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../api";
import type { Book, Entry, EntryFields, EntryRepeat } from "../types";

const REFRESH_MS = 120_000;
const newestFirst = (a: Entry, b: Entry) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at);

/** One month of money. Changes show at once, and are taken back if the server refuses them. */
export function useExpenses(month: string, onSignedOut: () => void) {
  const [books, setBooks] = useState<Record<string, Book>>({});
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(month);
  latest.current = month;
  const saving = useRef(0);
  const asked = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const last = useRef<Book | null>(null);

  const load = useCallback(async (forgetOthers = false) => {
    const mine = ++asked.current;
    try {
      const book = await api.expenses.month(latest.current);
      // Something newer is on its way, or would be overwritten by this.
      if (mine === asked.current && !saving.current) {
        setBooks((now) => ({ ...(forgetOthers ? {} : now), [book.month]: book }));
        setError(null);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return onSignedOut();
      if (mine === asked.current) setError(errorMessage(cause));
    }
  }, [onSignedOut]);

  useEffect(() => void load(), [load, month]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(); };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  /** Shows `expected` right away while `request` runs. Resolves to its result, or undefined if it failed. */
  const save = useCallback(async <T,>(request: () => Promise<T>, expected?: (book: Book) => Book) => {
    if (expected) {
      setBooks((now) => {
        const book = now[latest.current];
        return book ? { ...now, [book.month]: expected(book) } : now;
      });
    }
    saving.current++;
    let problem: string | null = null;
    let result: T | undefined;
    // One at a time, so that they reach the server in the order you made them.
    const mine = queue.current.then(request);
    queue.current = mine.catch(() => undefined);
    try {
      result = await mine;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) onSignedOut();
      problem = errorMessage(cause);
    }
    saving.current--;
    await load(true); // A change can also matter for the other months.
    if (problem) setError(problem);
    return problem ? undefined : { result: result as T };
  }, [load, onSignedOut]);

  const add = useCallback((fields: EntryFields & { repeat?: EntryRepeat | null; rule_id?: string | null }) => {
    const { repeat: _repeat, ...entry } = fields;
    const shown: Entry = { ...entry, id: `new-${crypto.randomUUID()}`, rule_id: entry.rule_id ?? null, created_at: new Date().toISOString() };
    return save(() => api.expenses.add(fields), (book) =>
      entry.day.slice(0, 7) === book.month ? { ...book, entries: [...book.entries, shown].sort(newestFirst) } : book);
  }, [save]);
  const change = useCallback((id: string, fields: Partial<EntryFields>) =>
    save(() => api.expenses.change(id, fields), (book) => ({
      ...book,
      entries: book.entries.map((e) => (e.id === id ? { ...e, ...fields } : e))
        .filter((e) => e.day.slice(0, 7) === book.month).sort(newestFirst),
    })), [save]);
  const remove = useCallback((id: string) =>
    save(() => api.expenses.remove(id), (book) => ({ ...book, entries: book.entries.filter((e) => e.id !== id) })), [save]);

  const book = books[month] ?? null;
  if (book) last.current = book;
  // While another month loads, the last one stays, dimmed, so that nothing jumps.
  return { book: book ?? last.current, loading: !book, error, setError, load, save, add, change, remove };
}
