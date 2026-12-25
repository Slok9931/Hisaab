import { createAction, type UnknownAction } from "@reduxjs/toolkit";
import { ApiError, errorMessage } from "../api";
import type { AppThunk } from "./index";
import { signedOut } from "./session";

export interface Loaded<T> {
  /** Null until it has been loaded once. */
  data: T | null;
  error: string | null;
}

interface LoadOptions {
  /** Asks the server again even if an answer is on its way, as that one may be too old. */
  fresh?: boolean;
  /** Keeps a problem to itself, for loading ahead. */
  quiet?: boolean;
}

const saved = createAction("saved");
/** How often something was saved, for what is worked out from several resources. */
export const saves = (state = 0, action: UnknownAction) => (saved.match(action) ? state + 1 : state);

/**
 * Something from the server that pages share. It stays when you leave a page, so coming back shows
 * it at once while it is loaded again. Changes show at once, and are taken back if the server
 * refuses them.
 *
 * `fetch` gets a key where there are several, such as the month. `put` adds what came to what is
 * there. After a change, only the new part can be trusted.
 */
export function createResource<T, Fresh = T, Key = void>(
  name: string,
  fetch: (key: Key) => Promise<Fresh>,
  put: (now: T | null, fresh: Fresh, changed: boolean) => T,
) {
  const shown = createAction<T>(`${name}/shown`);
  const failed = createAction<string | null>(`${name}/failed`);

  const reducer = (state: Loaded<T> = { data: null, error: null }, action: UnknownAction): Loaded<T> => {
    if (shown.match(action)) return { ...state, data: action.payload };
    if (failed.match(action)) return { ...state, error: action.payload };
    return state;
  };
  const current = (state: unknown) => (state as Record<string, Loaded<T>>)[name];

  let saving = 0;
  let asked = 0;
  let changed = false; // since it was last loaded
  let running: { key: Key; done: Promise<void> } | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const load = (key: Key, { fresh = false, quiet = false }: LoadOptions = {}): AppThunk<Promise<void>> =>
    (dispatch, getState) => {
      if (!fresh && running && running.key === key) return running.done;
      const mine = ++asked;
      const work = async () => {
        try {
          const got = await fetch(key);
          // Something newer is on its way, would be overwritten by this, or you have left.
          if (mine !== asked || saving || getState().session.status !== "signedIn") return;
          dispatch(shown(put(current(getState()).data, got, changed)));
          dispatch(failed(null));
          changed = false;
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 401) dispatch(signedOut());
          else if (mine === asked && !quiet) dispatch(failed(errorMessage(cause)));
        } finally {
          if (mine === asked) running = null;
        }
      };
      const done = work();
      running = { key, done };
      return done;
    };

  /**
   * Shows `expected` right away while `request` runs, then loads `key` again. Resolves to its
   * result, or null if it failed.
   */
  const save = <R>(key: () => Key, request: () => Promise<R>, expected?: (now: T) => T): AppThunk<Promise<{ result: R } | null>> =>
    async (dispatch, getState) => {
      const { data } = current(getState());
      if (expected && data) dispatch(shown(expected(data)));
      saving++;
      let problem: string | null = null;
      let answer: { result: R } | null = null;
      // One at a time, so that they reach the server in the order you made them.
      const mine = queue.then(request);
      queue = mine.catch(() => undefined);
      try {
        answer = { result: await mine };
        dispatch(saved());
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) dispatch(signedOut());
        problem = errorMessage(cause);
      }
      saving--;
      changed = true;
      if (getState().session.status !== "signedIn") return answer;
      await dispatch(load(key(), { fresh: true }));
      if (problem) dispatch(failed(problem));
      return answer;
    };

  /** Shows a change that is saved in some other way. */
  const set = (change: (now: T) => T): AppThunk<void> => (dispatch, getState) => {
    const { data } = current(getState());
    if (data) dispatch(shown(change(data)));
  };

  return { reducer, load, save, set, failed };
}
