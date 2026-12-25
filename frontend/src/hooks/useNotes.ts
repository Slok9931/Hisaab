import { useCallback, useEffect, useState } from "react";
import { useAppDispatch, useAppSelector } from "../store";
import { notes } from "../store/resources";
import { openNote } from "../store/saver";
import { useRefresh } from "./useRefresh";

const REFRESH_MS = 60_000;

/** All your notes without their text, from the store. Changing them is in store/saver.ts. */
export function useNotes() {
  const dispatch = useAppDispatch();
  const { data, error } = useAppSelector((state) => state.notes);
  const refresh = useCallback((fresh: boolean) => void dispatch(notes.load(undefined, { fresh })), [dispatch]);
  useRefresh(refresh, REFRESH_MS);
  return { notes: data, error, load: () => refresh(true), dismiss: () => void dispatch(notes.failed(null)) };
}

/** One note with its text. It is loaded if it isn't there yet, or if another device changed it. */
export function useNote(id: string) {
  const dispatch = useAppDispatch();
  const note = useAppSelector((state) => state.notebook.open[id]);
  const status = useAppSelector((state) => state.notebook.status[id]);
  const newest = useAppSelector((state) => state.notes.data?.find((n) => n.id === id)?.version);
  const [problem, setProblem] = useState<"gone" | "offline" | null>(null);
  const old = !note || (!status && newest !== undefined && newest > note.version);

  const load = useCallback(async () => {
    setProblem(null);
    const result = await dispatch(openNote(id));
    if (result !== "ready") setProblem(result);
  }, [dispatch, id]);
  useEffect(() => { if (old) void load(); }, [old, newest, load]);

  return { note, status, old, problem, load };
}
