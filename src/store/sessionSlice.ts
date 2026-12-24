import type { StateCreator } from "zustand";
import type { AppStore, SessionSlice } from "@/store/types";
import { createIdentityActions } from "@/store/session/identity";
import { createSignInActions } from "@/store/session/signIn";
import { createSignOutActions } from "@/store/session/signOut";
import { createAccountActions } from "@/store/session/account";

export const createSessionSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  SessionSlice
> = (...args) => ({
  ...createIdentityActions(...args),
  ...createSignInActions(...args),
  ...createSignOutActions(...args),
  ...createAccountActions(...args),
});
