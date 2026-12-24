import { api } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import {
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/lib/queryClient";
import type { StateCreator } from "zustand";
import type { AppStore, GroupsSlice } from "@/store/types";

export const createManageActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    GroupsSlice,
    | "transferOwnership"
    | "updateGroup"
    | "archiveGroup"
    | "leaveGroup"
  >
> = (set, get) => ({
  transferOwnership: async (groupId, newOwnerId) => {
    if (!navigator.onLine) {
      throw new Error(
        "You're offline. Reconnect to transfer ownership."
      );
    }
    const t = get().tokens[groupId];
    const ownerId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !ownerId) {
      throw new Error("Only the group owner can transfer ownership.");
    }
    await api.transferGroupOwnership(
      groupId,
      newOwnerId,
      ownerId,
      generateNonce()
    );
    get().pushToast("Group ownership transferred", "success");
    await Promise.all([
      invalidateGroupQueries(groupId),
      invalidateUserGroups(get().currentUser?.id),
    ]);
  },

  updateGroup: async (groupId, payload) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to update group settings.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Only the group owner can update group settings.");
    }
    await api.updateGroup(groupId, payload, personId, generateNonce());
    get().pushToast("Group updated", "success");
    await Promise.all([
      invalidateGroupQueries(groupId),
      invalidateUserGroups(get().currentUser?.id),
    ]);
  },

  archiveGroup: async (groupId, archived) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to update archive status.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Only the group owner can archive this group.");
    }
    await api.archiveGroup(groupId, archived, personId, generateNonce());
    get().pushToast(
      archived ? "Group archived (read-only)" : "Group restored",
      "info"
    );
    await Promise.all([
      invalidateGroupQueries(groupId),
      invalidateUserGroups(get().currentUser?.id),
    ]);
  },

  leaveGroup: async (groupId) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to leave this group.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join this group first.");
    }
    await api.leaveGroup(groupId, personId, generateNonce());
    const userId = get().currentUser?.id;
    set((s) => {
      const nextTokens = { ...s.tokens };
      delete nextTokens[groupId];
      const leavingActive =
        s.activeNav === "group" && s.activeGroupId === groupId;
      return {
        pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
        tokens: nextTokens,
        ...(leavingActive
          ? { activeNav: "dashboard" as const, activeGroupId: null }
          : {}),
      };
    });
    queryClient.removeQueries({ queryKey: ["group", groupId] });
    await invalidateUserGroups(userId);
    get().pushToast("Left group", "info");
  },
});
