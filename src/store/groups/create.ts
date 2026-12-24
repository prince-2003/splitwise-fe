import { api, type RawGroupDetail, type RawUserGroup } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { formatLinkExpiry } from "@/domain/inviteExpiry";
import {
  bindAccountKeyToGroup,
  generateNonce,
  getDeviceLabel,
  hasAccountKey,
  prepareGroupKeyForRegistration,
  syncGroupKeyToAccount,
} from "@/lib/deviceAuth";
import {
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { StateCreator } from "zustand";
import {
  getCachedUserGroups,
  isTokenForUser,
  hasTrustedAccountToken,
} from "@/store/helpers";
import type { AppStore, GroupsSlice } from "@/store/types";
import { directGroupInFlight } from "@/store/groups/shared";

export const createCreateActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    GroupsSlice,
    | "createGroup"
    | "ensureDirectGroup"
    | "addFriend"
  >
> = (set, get) => ({
  createGroup: async ({ name, category, members }) => {
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first before creating a group.");
    }
    let accountKeyReady = await hasAccountKey();
    if (!accountKeyReady) {
      for (const [gid, tok] of Object.entries(get().tokens)) {
        if (isTokenForUser(tok, user.id, true)) {
          if (await syncGroupKeyToAccount(gid)) {
            accountKeyReady = true;
            break;
          }
        }
      }
    }
    const isTrusted = hasTrustedAccountToken(
      get().tokens,
      user.id,
      accountKeyReady,
      get().accountKeyTrusted
    );
    if (!isTrusted) {
      throw new Error("Please verify this device before creating a group.");
    }

    const res = await api.createGroup(
      { name, category, members },
      user.id,
      generateNonce()
    );
    const groupId = res.group._id;

    const myClaim = res.claimTokens?.[user.id];
    if (myClaim) {
      const pubJwk = await prepareGroupKeyForRegistration(groupId);
      const claimed = await api.claimMemberToken(
        groupId,
        myClaim,
        res.groupSecret,
        pubJwk,
        getDeviceLabel()
      );
      get().setGroupTokens(groupId, {
        keyRegistered: true,
        trustedForAccount: true,
        personId: claimed.personId,
      });
    } else {
      await prepareGroupKeyForRegistration(groupId);
      get().setGroupTokens(groupId, {
        keyRegistered: true,
        trustedForAccount: true,
        personId: user.id,
      });
    }

    set({
      accountKeyTrusted: true,
      accountKeyOwnerEmail:
        get().currentUser?.email?.trim().toLowerCase() ?? null,
    });

    await Promise.all([
      invalidateUserGroups(user.id),
      invalidateGroupQueries(groupId),
    ]);
    set({ activeNav: "group", activeGroupId: groupId });
    get().pushToast(`Group "${name}" created`, "success");
    return groupId;
  },

  ensureDirectGroup: async (friendId, friendHint) => {
    const me = get().currentUser;
    if (!me) throw new Error("Please sign in first.");
    if (!friendId) throw new Error("Friend not found.");
    if (friendId === me.id) {
      throw new Error("You cannot split with yourself.");
    }
    if (friendHint?.deleted) {
      throw new Error("This account has been deleted.");
    }

    const flightKey = `${me.id}:${friendId}`;
    const existingFlight = directGroupInFlight.get(flightKey);
    if (existingFlight) {
      return existingFlight;
    }

    const tokens = get().tokens;
    const candidateMap = new Map<string, RawUserGroup | RawGroupDetail>();
    for (const g of getCachedUserGroups(me.id)) {
      if (g?._id) candidateMap.set(g._id, g);
    }
    for (const [gid, tok] of Object.entries(tokens)) {
      if (!isTokenForUser(tok, me.id, true) || candidateMap.has(gid)) {
        continue;
      }
      const detail = queryClient.getQueryData<RawGroupDetail>(
        queryKeys.groupDetail(gid)
      );
      if (detail?._id) candidateMap.set(detail._id, detail);
    }

    const isTwoMemberDirectMatch = (
      g: RawUserGroup | RawGroupDetail
    ): boolean => {
      // A ledger converted into a group (someone was added) is never a 1:1 again.
      if (g.isDirect === false) return false;
      if (!Array.isArray(g.members) || g.members.length !== 2) return false;
      if (!isTokenForUser(get().tokens[g._id], me.id, true)) return false;
      const ids = new Set(g.members.map((m) => m._id));
      return ids.has(me.id) && ids.has(friendId);
    };

    const candidates = Array.from(candidateMap.values());
    const existing =
      candidates.find(
        (g) => isTwoMemberDirectMatch(g) && g.isDirect === true
      ) ??
      candidates.find(
        (g) => isTwoMemberDirectMatch(g) && g.category === "default"
      ) ?? candidates.find((g) => isTwoMemberDirectMatch(g));

    if (existing) {
      set({ activeNav: "group", activeGroupId: existing._id });
      return existing._id;
    }

    if (!navigator.onLine) {
      throw new Error(
        "You're offline. Reconnect to open this 1-on-1 ledger."
      );
    }

    let friendEmail = friendHint?.email?.trim() || undefined;
    if (!friendEmail) {
      for (const g of candidateMap.values()) {
        const match = g.members?.find(
          (m) => m._id === friendId && m.email?.trim()
        );
        if (match?.email?.trim()) {
          friendEmail = match.email.trim();
          break;
        }
      }
    }
    if (!friendEmail) {
      const detailQueries = queryClient.getQueriesData<RawGroupDetail>({
        queryKey: ["group"],
      });
      for (const [key, detail] of detailQueries) {
        if (
          key[2] !== "detail" ||
          !detail ||
          !Array.isArray(detail.members)
        ) {
          continue;
        }
        const match = detail.members.find(
          (m) => m._id === friendId && m.email?.trim()
        );
        if (match?.email?.trim()) {
          friendEmail = match.email.trim();
          break;
        }
      }
    }

    const task = (async () => {
      const res = await api.ensureDirectGroup(
        friendId,
        me.id,
        generateNonce(),
        friendEmail
      );
      const groupId = res.group._id;
      await bindAccountKeyToGroup(groupId);
      get().setGroupTokens(groupId, {
        keyRegistered: true,
        trustedForAccount: true,
        personId: me.id,
      });

      queryClient.setQueryData<RawUserGroup[]>(
        queryKeys.userGroups(me.id),
        (prev) => {
          const list = Array.isArray(prev) ? prev : [];
          const hasGroup = list.some((g) => g._id === groupId);
          return hasGroup
            ? list.map((g) => (g._id === groupId ? res.group : g))
            : [res.group, ...list];
        }
      );
      queryClient.setQueryData<RawGroupDetail>(
        queryKeys.groupDetail(groupId),
        res.group
      );

      set({ activeNav: "group", activeGroupId: groupId });

      if (res.created && res.claimToken && res.groupSecret) {
        const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}&claim=${res.claimToken}`;
        const copied = await copyToClipboard(personalUrl);
        const expiry = formatLinkExpiry(res.claimTokenExpiresAt);
        // Browsers may refuse the copy after network calls (no user gesture
        // left); never drop the invite silently, say where to get the link.
        const friendName = friendHint?.name?.trim() || "your friend";
        get().pushToast(
          copied
            ? `Personal invite link copied${expiry ? ` (${expiry})` : ""}. Send it to ${friendName} so they can join.`
            : `Opened ${res.group.name}. To invite ${friendName}, open Share & Members and copy their invite link.`,
          copied ? "success" : "info"
        );
      } else {
        get().pushToast(`Opened ${res.group.name}`, "info");
      }

      return groupId;
    })();

    directGroupInFlight.set(flightKey, task);
    try {
      return await task;
    } finally {
      if (directGroupInFlight.get(flightKey) === task) {
        directGroupInFlight.delete(flightKey);
      }
    }
  },

  addFriend: async (name, email) => {
    const me = get().currentUser;
    if (!me) {
      throw new Error("Please sign in first.");
    }
    if (!me.id || !get().accountKeyTrusted) {
      throw new Error("Verify this device before adding friends.");
    }
    const p = await api.resolveContact(
      name.trim(),
      email.trim(),
      me.id,
      generateNonce()
    );
    if (p._id === me.id) {
      throw new Error("You cannot add yourself as a friend.");
    }
    await get().ensureDirectGroup(p._id, {
      id: p._id,
      name: p.name,
      email: p.email,
    });
  },
});
