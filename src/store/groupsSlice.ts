import type { StateCreator } from "zustand";
import type { AppStore, GroupsSlice } from "@/store/types";
import { createInviteActions } from "@/store/groups/invite";
import { createCreateActions } from "@/store/groups/create";
import { createManageActions } from "@/store/groups/manage";
export { JOIN_NEEDS_SIGN_IN } from "@/store/groups/shared";

export const createGroupsSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  GroupsSlice
> = (...args) => ({
  ...createInviteActions(...args),
  ...createCreateActions(...args),
  ...createManageActions(...args),
});
