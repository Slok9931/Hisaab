import { useCallback, useMemo, useRef } from "react";
import { api } from "../api";
import { useAppDispatch, useAppSelector } from "../store";
import { books } from "../store/resources";
import type { Book, Entry, EntryFields, EntryRepeat } from "../types";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 120_000;
const newestFirst = (a: Entry, b: Entry) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at);

/** One month of money, from the store. */
export function useExpenses(month: string) {
  const dispatch = useAppDispatch();
  const { data, error } = useAppSelector((state) => state.books);
  const latest = useRef(month);
  latest.current = month;
  const last = useRef<Book | null>(null);
  const refresh = useCallback((fresh: boolean) => void dispatch(books.load(month, { fresh })), [dispatch, month]);
  useRefresh(refresh, REFRESH_MS);

  const actions = useMemo(() => {
    /** Shows `expected` right away while `request` runs. Resolves to its result, or null if it failed. */
    const save = <T>(request: () => Promise<T>, expected?: (book: Book) => Book) => {
      const change = expected && ((now: Record<string, Book>) => {
        const book = now[latest.current];
        return book ? { ...now, [book.month]: expected(book) } : now;
      });
      return dispatch(books.save(() => latest.current, request, change));
    };
    return {
      save,
      load: () => void dispatch(books.load(latest.current, { fresh: true })),
      setError: (problem: string | null) => void dispatch(books.failed(problem)),
      add: (fields: EntryFields & { repeat?: EntryRepeat | null; rule_id?: string | null }) => {
        const { repeat: _repeat, ...entry } = fields;
        const shown: Entry = { ...entry, id: `new-${crypto.randomUUID()}`, rule_id: entry.rule_id ?? null, created_at: new Date().toISOString() };
        return save(() => api.expenses.add(fields), (book) =>
          entry.day.slice(0, 7) === book.month ? { ...book, entries: [...book.entries, shown].sort(newestFirst) } : book);
      },
      change: (id: string, fields: Partial<EntryFields>) =>
        save(() => api.expenses.change(id, fields), (book) => ({
          ...book,
          entries: book.entries.map((e) => (e.id === id ? { ...e, ...fields } : e))
            .filter((e) => e.day.slice(0, 7) === book.month).sort(newestFirst),
        })),
      remove: (id: string) =>
        save(() => api.expenses.remove(id), (book) => ({ ...book, entries: book.entries.filter((e) => e.id !== id) })),
    };
  }, [dispatch]);

  const book = data?.[month] ?? null;
  if (book) last.current = book;
  // While another month loads, the last one stays, dimmed, so that nothing jumps.
  return { book: book ?? last.current, loading: !book, error, ...actions };
}
