import { combineReducers, configureStore, type ThunkAction, type ThunkDispatch, type UnknownAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector, useStore } from "react-redux";
import type { Book, Fitness, Habit, Job, NoteSummary, Review, Story, TaskList } from "../types";
import { chat, type Chat } from "./chat";
import { notebook, type Notebook } from "./notebook";
import { saves, type Loaded } from "./resource";
import { books, fitness, habits, jobs, notes, reviews, stories, tasks } from "./resources";
import { session, signedOut, type Session } from "./session";

export interface RootState {
  session: Session;
  chat: Chat;
  tasks: Loaded<TaskList>;
  habits: Loaded<Habit[]>;
  /** Expenses, by month such as "2026-12". */
  books: Loaded<Record<string, Book>>;
  fitness: Loaded<Fitness>;
  jobs: Loaded<Job[]>;
  stories: Loaded<Story[]>;
  /** Weeks looked back on, by their Sunday. */
  reviews: Loaded<Record<string, Review>>;
  /** Counts what was saved, as the weeks are worked out from all of it. */
  saves: number;
  notes: Loaded<NoteSummary[]>;
  /** The text of the notes you have opened. */
  notebook: Notebook;
}

const everything = combineReducers({
  session,
  chat,
  tasks: tasks.reducer,
  habits: habits.reducer,
  books: books.reducer,
  fitness: fitness.reducer,
  jobs: jobs.reducer,
  stories: stories.reducer,
  reviews: reviews.reducer,
  saves,
  notes: notes.reducer,
  notebook,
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
/** What a thunk gets to dispatch with. */
export type AnyDispatch = ThunkDispatch<RootState, unknown, UnknownAction>;
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
export const useAppStore = useStore.withTypes<AppStore>();
