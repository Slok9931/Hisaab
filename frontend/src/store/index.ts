import { combineReducers, configureStore, type ThunkAction, type UnknownAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector, useStore } from "react-redux";
import type { Book, Job, Story, TaskList } from "../types";
import { chat, type Chat } from "./chat";
import type { Loaded } from "./resource";
import { books, jobs, stories, tasks } from "./resources";
import { session, signedOut, type Session } from "./session";

export interface RootState {
  session: Session;
  chat: Chat;
  tasks: Loaded<TaskList>;
  /** Expenses, by month such as "2026-12". */
  books: Loaded<Record<string, Book>>;
  jobs: Loaded<Job[]>;
  stories: Loaded<Story[]>;
}

const everything = combineReducers({
  session,
  chat,
  tasks: tasks.reducer,
  books: books.reducer,
  jobs: jobs.reducer,
  stories: stories.reducer,
});

/** What Hisaab knows while it is open. Nothing is kept on the device, and signing out empties it. */
export const store = configureStore({
  reducer: (state: RootState | undefined, action: UnknownAction) =>
    everything(signedOut.match(action) ? undefined : state, action),
  // These walk through everything on every change, which is slow with long lists.
  middleware: (defaults) => defaults({ serializableCheck: false, immutableCheck: false }),
});

export type AppStore = typeof store;
export type AppDispatch = AppStore["dispatch"];
export type AppThunk<R> = ThunkAction<R, RootState, unknown, UnknownAction>;
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
export const useAppStore = useStore.withTypes<AppStore>();
