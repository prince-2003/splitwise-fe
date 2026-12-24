import { queryClient } from "@/lib/queryClient";
import {
  clearGuestSecret,
  readGuestSecret,
  writeGuestSecret,
} from "@/lib/storageConstants";
import type { StateCreator } from "zustand";
import { isTokenForUser, restoreHeldChanges } from "@/store/helpers";
import type { AppStore, SessionSlice } from "@/store/types";

export const createIdentityActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    SessionSlice,
    | "currentUser"
    | "accountKeyTrusted"
    | "oneMoreStep"
    | "noDeviceLeft"
    | "askAboutOldDevice"
    | "accountKeyOwnerEmail"
    | "accountKeyOwnerId"
    | "rememberedAccounts"
    | "tokens"
    | "setGroupTokens"
    | "pruneRemovedGroupTokens"
  >
> = (set, get) => ({
  currentUser: null,

  accountKeyTrusted: false,

  oneMoreStep: null,

  noDeviceLeft: false,

  askAboutOldDevice: false,

  accountKeyOwnerEmail: null,

  accountKeyOwnerId: null,

  rememberedAccounts: {},

  tokens: {},

  setGroupTokens: (groupId, patch) =>
    set((s) => {
      const prev = s.tokens[groupId] ?? {
        keyRegistered: false,
      };
      const keyRegistered =
        patch.keyRegistered ?? prev.keyRegistered ?? false;
      const trustedForAccount =
        patch.trustedForAccount ?? prev.trustedForAccount;
      const personId = patch.personId ?? prev.personId;

      if (keyRegistered) {
        clearGuestSecret(groupId);
        const isOwnTrustedKey =
          s.accountKeyTrusted &&
          trustedForAccount === true &&
          !!personId &&
          personId === s.currentUser?.id;
        return {
          ...(isOwnTrustedKey ? restoreHeldChanges(s, groupId) : {}),
          tokens: {
            ...s.tokens,
            [groupId]: {
              keyRegistered: true,
              ...(personId !== undefined ? { personId } : {}),
              ...(trustedForAccount !== undefined
                ? { trustedForAccount }
                : {}),
            },
          },
        };
      }

      const nextSecret =
        patch.groupSecret ?? prev.groupSecret ?? readGuestSecret(groupId);
      if (nextSecret) {
        writeGuestSecret(groupId, nextSecret);
      }
      return {
        tokens: {
          ...s.tokens,
          [groupId]: {
            ...(nextSecret ? { groupSecret: nextSecret } : {}),
            keyRegistered: false,
            ...(personId !== undefined ? { personId } : {}),
            ...(trustedForAccount !== undefined
              ? { trustedForAccount }
              : {}),
          },
        },
      };
    }),

  pruneRemovedGroupTokens: (serverGroupIds) => {
    const userId = get().currentUser?.id;
    if (!userId) return;
    const serverSet = new Set(serverGroupIds);
    const curTokens = get().tokens;
    const removedIds: string[] = [];
    for (const [gid, tok] of Object.entries(curTokens)) {
      if (isTokenForUser(tok, userId, true) && !serverSet.has(gid)) {
        removedIds.push(gid);
      }
    }
    const curState = get();
    const kickedActive =
      curState.activeNav === "group" &&
      !!curState.activeGroupId &&
      removedIds.includes(curState.activeGroupId);

    if (removedIds.length === 0 && !kickedActive) return;

    set((s) => {
      const nextTokens = { ...s.tokens };
      for (const rid of removedIds) {
        delete nextTokens[rid];
      }
      return {
        tokens: nextTokens,
        ...(kickedActive
          ? { activeNav: "dashboard" as const, activeGroupId: null }
          : {}),
      };
    });
    for (const rid of removedIds) {
      queryClient.removeQueries({ queryKey: ["group", rid] });
    }
  },
});
