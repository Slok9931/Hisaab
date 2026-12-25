import { createAction, createReducer } from "@reduxjs/toolkit";
import type { User } from "../types";

export type Session =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "signedOut" }
  | { status: "signedIn"; user: User };

export const sessionChanged = createAction<Session>("session/changed");
/** Also empties the rest of the store, see index.ts. */
export const signedOut = createAction("session/signedOut");

export const session = createReducer<Session>({ status: "loading" }, (builder) => builder
  .addCase(sessionChanged, (_, { payload }) => payload)
  .addCase(signedOut, () => ({ status: "signedOut" })));
