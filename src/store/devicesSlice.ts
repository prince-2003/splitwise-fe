import { DEVICE_LIMIT_REVOKE_REASON } from "@/contract";
import { api } from "@/lib/api";
import { bindAccountKeyToGroup, clearActiveAccountKeys, exportAccountPublicKeyJwk, forgetAccountKey, generateNonce, getAccountKeyKid, getCurrentGroupKeyKid, getDeviceLabel, hasAccountKey } from "@/lib/deviceAuth";
import { deviceChoiceCancelled, devicesToChooseFrom, isDeviceChoiceCancelled } from "@/domain/deviceLimit";
import { clearPersistedQueryCache, invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { StateCreator } from "zustand";
import { holdChanges, purgeForeignSessionTokens, isTokenForUser, PAIRING_LINK_TTL_MS } from "@/store/helpers";
import { pairing, clearPairingInFlight } from "@/store/pairing";
import type { AppStore, IncomingApproval, DevicesSlice } from "@/store/types";
import { dropPushSubscription } from "@/store/push";

export const createDevicesSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  DevicesSlice
> = (set, get) => ({
  pendingApprovalRequest: null,
  approvalStatus: null,
  accountPairingCache: null,
  devicePicker: null,

  withDeviceChoice: async (run) => {
    // This browser's own dead entry, after it lost its key, is the first to make room.
    let removeKid: string | undefined = get().accountKids[get().unconfirmedAccountId ?? ""];
    try {
      for (;;) {
        try {
          return await run({ canChooseDevice: true, ...(removeKid ? { removeKid } : {}) });
        } catch (err) {
          const devices = devicesToChooseFrom(err);
          if (!devices) throw err;
          removeKid = await new Promise<string>((resolve, reject) => {
            set({
              devicePicker: {
                devices,
                busy: false,
                choose: (kid) => {
                  set((s) => ({ devicePicker: s.devicePicker && { ...s.devicePicker, busy: true } }));
                  resolve(kid);
                },
                cancel: () => reject(deviceChoiceCancelled()),
              },
            });
          });
        }
      }
    } finally {
      set({ devicePicker: null });
    }
  },

  generateDeviceLinkUrl: async (groupId) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error(
        "Only verified group members can link another device."
      );
    }
    const res = await api.createDeviceLink(
      groupId,
      personId,
      generateNonce()
    );
    const inv = await api.getInviteSecret(
      groupId,
      personId,
      generateNonce()
    );
    return `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&link=${res.linkToken}`;
  },

  fetchMyDevices: async (groupId) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) return [];
    return queryClient.fetchQuery({
      queryKey: queryKeys.groupDevices(groupId),
      queryFn: () => api.getMyDevices(groupId, personId, generateNonce()),
    });
  },

  revokeDevice: async (groupId, kid) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    await api.revokeDevice(groupId, kid, personId, generateNonce());
    await queryClient.invalidateQueries({
      queryKey: queryKeys.groupDevices(groupId),
      exact: true,
    });
    get().pushToast("Device revoked", "info");
  },

  generateMemberRecoveryUrl: async (groupId, targetPersonId) => {
    const t = get().tokens[groupId];
    const ownerId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !ownerId) {
      throw new Error("Only the group owner can generate a recovery link.");
    }
    const res = await api.recoverMemberDevice(
      groupId,
      targetPersonId,
      ownerId,
      generateNonce()
    );
    const inv = await api.getInviteSecret(
      groupId,
      ownerId,
      generateNonce()
    );
    return `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&link=${res.linkToken}`;
  },

  fetchAccountDevices: async () => {
    const user = get().currentUser;
    if (!user) return [];
    return queryClient.fetchQuery({
      queryKey: queryKeys.accountDevices(user.id),
      queryFn: () => api.listAccountDevices(user.id, generateNonce()),
    });
  },

  revokeAccountDevice: async (kid) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to revoke a device.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please verify this device first.");
    }
    await api.revokeAccountDevice(kid, user.id, generateNonce());
    await queryClient.invalidateQueries({
      queryKey: queryKeys.accountDevices(user.id),
      exact: true,
    });
    get().pushToast("Device revoked", "info");
  },

  dismissOutgoingApproval: () =>
    set({ pendingApprovalRequest: null, approvalStatus: null }),

  resendOutgoingApproval: async () => {
    const user = get().currentUser;
    if (!user) return;
    if (!navigator.onLine) {
      get().pushToast(
        "You're offline. Reconnect to resend approval request.",
        "error"
      );
      return;
    }
    try {
      const pubJwk = await exportAccountPublicKeyJwk();
      const res = await api.requestDeviceApproval(
        user.email,
        pubJwk,
        getDeviceLabel()
      );
      if (res.requiresApproval && res.requestId && res.code) {
        set({
          pendingApprovalRequest: {
            requestId: res.requestId,
            code: res.code,
            pollToken: res.pollToken,
          },
          approvalStatus: "waiting",
        });
        get().pushToast(
          `Enter code ${res.code} on your other device to approve`,
          "success"
        );
      } else if (res.hasRegisteredDevices === false) {
        set({ pendingApprovalRequest: null, approvalStatus: "no_device" });
        get().pushToast(
          "No verified device found yet. Open your group invite link to verify.",
          "info"
        );
      } else {
        get().pushToast(
          "No other registered device found for this account",
          "info"
        );
      }
    } catch (err) {
      get().pushToast(
        err instanceof Error
          ? err.message
          : "Could not resend approval request",
        "error"
      );
    }
  },

  unlockWithLinkUrl: async (rawUrl) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new Error("Please paste an invite or recovery link.");
    }
    let params: URLSearchParams;
    try {
      const parsed = new URL(
        trimmed.startsWith("http")
          ? trimmed
          : `${window.location.origin}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`
      );
      params = parsed.searchParams;
    } catch {
      throw new Error("That does not look like a valid Splitr link.");
    }

    const accountLink = params.get("accountLink") || undefined;
    const groupId = params.get("group") || undefined;
    const secret = params.get("secret") || undefined;
    const claim = params.get("claim") || undefined;
    const link = params.get("link") || undefined;

    // Account / recovery links sign in as *someone else*: remember the active
    // account first (its key stays with it), so the new identity starts with a
    // fresh key. A claim link never needs that: it is accepted signed by the
    // current account, or by email code, and a mismatch is handled there.
    if (accountLink || (groupId && link)) {
      const st = get();
      if (st.currentUser && st.accountKeyTrusted) {
        await st.switchAccountCleanly();
      } else if (
        !st.currentUser &&
        !st.accountKeyOwnerEmail &&
        Object.keys(st.tokens).length === 0 &&
        (await hasAccountKey())
      ) {
        await clearActiveAccountKeys([]);
      }
    }

    if (accountLink) {
      await get().completeAccountLink(accountLink);
      return;
    }
    if (groupId && (secret || claim || link)) {
      const ok = await get().openInviteGroup(groupId, secret, claim, link);
      if (!ok) {
        throw new Error("Could not open invite or recovery link.");
      }
      return;
    }
    throw new Error("Link is missing invite or recovery parameters.");
  },

  applyApprovedGroups: async (groups, approvedPersonId) => {
    const prevUser = get().currentUser;
    if (!prevUser || !get().pendingApprovalRequest) return;
    // Sign-in of an existing account starts without a personId (POST /users
    // no longer reveals it); the approval response is where we learn it.
    const personId = approvedPersonId || prevUser.id;
    if (!personId) {
      // Approved but id unknown (legacy server/WS replay): fetch via poll.
      set({ approvalStatus: "waiting" });
      return;
    }
    const user =
      prevUser.id === personId ? prevUser : { ...prevUser, id: personId };
    set((s) => ({
      ...(prevUser.id !== personId
        ? {
            currentUser: user,
            tokens: purgeForeignSessionTokens(s.tokens, personId),
          }
        : {}),
      accountKeyTrusted: true,
      accountKeyOwnerEmail: user.email.trim().toLowerCase(),
      pendingApprovalRequest: null,
      approvalStatus: null,
      oneMoreStep: null,
    }));
    for (const g of groups) {
      await bindAccountKeyToGroup(g.groupId);
      get().setGroupTokens(g.groupId, {
        keyRegistered: true,
        trustedForAccount: true,
        personId: user.id,
      });
    }
    await invalidateUserGroups(user.id);
    await Promise.all(
      groups.map((g) => invalidateGroupQueries(g.groupId))
    );
    // Signing in to an existing account starts without a name (the server never
    // reveals it before approval): learn it from the account's groups.
    try {
      const raw = await queryClient.fetchQuery({
        queryKey: queryKeys.userGroups(user.id),
        queryFn: () => api.getUserGroups(user.id, generateNonce()),
      });
      const me = raw
        .flatMap((g) => g.members)
        .find((m) => m._id === user.id);
      if (me?.name && get().currentUser?.id === user.id) {
        set((s) =>
          s.currentUser && s.currentUser.name !== me.name
            ? { currentUser: { ...s.currentUser, name: me.name } }
            : {}
        );
      }
    } catch {
      // Cosmetic only
    }
    get().pushToast("Device approved. Full access unlocked", "success");
  },

  handleApprovalOutcome: (status) => {
    if (!get().pendingApprovalRequest) return;
    set({ pendingApprovalRequest: null, approvalStatus: status });
    if (status === "denied") {
      get().pushToast(
        "Sign-in request was denied on your other device",
        "error"
      );
    } else if (status === "expired") {
      get().pushToast(
        "Approval code expired. Tap Resend to try again",
        "info"
      );
    }
  },

  setIncomingApprovals: (list, replay = true) => {
    const userId = get().currentUser?.id;
    if (!userId) return;
    if (replay) {
      queryClient.setQueryData(queryKeys.accountApprovals(userId), list);
      return;
    }
    queryClient.setQueryData<IncomingApproval[]>(
      queryKeys.accountApprovals(userId),
      (prev) => {
        const existing = Array.isArray(prev) ? prev : [];
        const seen = new Set(list.map((r) => r._id));
        return [...list, ...existing.filter((r) => !seen.has(r._id))];
      }
    );
  },

  pollOutgoingApproval: async () => {
    const req = get().pendingApprovalRequest;
    const user = get().currentUser;
    if (!req || !user || !navigator.onLine) return;
    try {
      const res = await api.getDeviceApprovalStatus(
        req.requestId,
        req.pollToken
      );
      if (res.status === "approved" && res.groups) {
        await get().applyApprovedGroups(res.groups, res.personId);
      } else if (res.status === "denied" || res.status === "expired") {
        get().handleApprovalOutcome(res.status);
      }
    } catch {
      // Ignore transient poll errors
    }
  },

  checkIncomingApprovals: async () => {
    const user = get().currentUser;
    if (!user || !navigator.onLine) return;
    await queryClient.invalidateQueries({
      queryKey: queryKeys.accountApprovals(user.id),
      exact: true,
    });
  },

  handleDeviceRevoked: async (revokedKid, force = false, reason) => {
    const user = get().currentUser;
    if (!user) return;
    const currentTokens = get().tokens;
    const matchedGroupIds: string[] = [];

    if (revokedKid) {
      const accountKid = await getAccountKeyKid();
      if (accountKid && accountKid === revokedKid) {
        for (const [gid, tok] of Object.entries(currentTokens)) {
          if (isTokenForUser(tok, user.id, true)) {
            matchedGroupIds.push(gid);
          }
        }
      } else {
        for (const [gid, tok] of Object.entries(currentTokens)) {
          if (!isTokenForUser(tok, user.id, true)) continue;
          const gKid = await getCurrentGroupKeyKid(gid);
          if (gKid && gKid === revokedKid) {
            matchedGroupIds.push(gid);
          }
        }
      }
      // Another device was revoked, not this browser (unless 0-group account key matched or forced)
      if (
        !force &&
        matchedGroupIds.length === 0 &&
        !(accountKid && accountKid === revokedKid)
      ) {
        return;
      }
    } else {
      for (const [gid, tok] of Object.entries(currentTokens)) {
        if (isTokenForUser(tok, user.id, true)) {
          matchedGroupIds.push(gid);
        }
      }
    }

    if (!force && matchedGroupIds.length === 0 && !revokedKid) return;

    clearPairingInFlight();
    // Only the device limit keeps unsynced changes. A device someone revoked may be lost or
    // stolen, so nothing of the account stays on it.
    const overLimit = reason === DEVICE_LIMIT_REVOKE_REASON;
    set((s) => {
      const nextTokens = { ...s.tokens };
      for (const gid of matchedGroupIds) {
        delete nextTokens[gid];
      }
      const heldChanges = { ...s.heldChanges };
      delete heldChanges[user.id];
      const accountKids = { ...s.accountKids };
      delete accountKids[user.id];
      return {
        ...(overLimit ? holdChanges(s, user.id) : { heldChanges }),
        currentUser: null,
        accountKeyTrusted: false,
        accountKeyOwnerEmail: null,
        accountKeyOwnerId: null,
        accountKids,
        tokens: nextTokens,
        pendingQueue: [],
        pendingNudgeReads: [],
        conflicts: [],
        pendingApprovalRequest: null,
        approvalStatus: null,
        accountPairingCache: null,
        sentNudgeCooldowns: {},
        activeNav: "dashboard" as const,
        activeGroupId: null,
      };
    });
    // Only this account's keys: other remembered accounts keep theirs.
    await clearActiveAccountKeys(
      Object.entries(currentTokens)
        .filter(([, t]) => t?.keyRegistered && t.personId === user.id)
        .map(([gid]) => gid)
    );
    await forgetAccountKey(user.id);
    await clearPersistedQueryCache();
    // The server already dropped this key's push subscription; drop ours too.
    await dropPushSubscription(null);
    get().pushToast(
      !overLimit
        ? "This device was revoked from another device. You have been signed out."
        : get().heldChanges[user.id]
          ? "This device was signed out because your account reached its device limit. Sign in here again to send your unsynced changes."
          : "This device was signed out because your account reached its device limit.",
      "error"
    );
  },

  respondIncomingApproval: async (requestId, action, code, removeKid) => {
    if (!navigator.onLine) {
      get().pushToast(
        "You're offline. Reconnect to approve or deny this sign-in.",
        "error"
      );
      return;
    }
    const user = get().currentUser;
    if (!user) return;
    const res = await api.respondToDeviceApproval(
      requestId,
      action,
      user.id,
      generateNonce(),
      code,
      removeKid
    );
    queryClient.setQueryData<IncomingApproval[]>(
      queryKeys.accountApprovals(user.id),
      (prev = []) => prev.filter((r) => r._id !== requestId)
    );
    void queryClient.invalidateQueries({
      queryKey: queryKeys.accountApprovals(user.id),
      exact: true,
    });
    get().pushToast(
      action === "approve"
        ? `New device approved${res?.removedDevice ? `. ${res.removedDevice} was signed out.` : ""}`
        : "Sign-in request denied",
      action === "approve" ? "success" : "info"
    );
  },

  generateAccountLinkUrl: async () => {
    const user = get().currentUser;
    if (!user) {
      throw new Error(
        "Please sign in first before linking another device."
      );
    }
    const res = await api.createAccountLink(user.id, generateNonce());
    return `${window.location.origin}/?accountLink=${res.accountLinkToken}`;
  },

  cancelAccountPairingLink: async () => {
    const user = get().currentUser;
    clearPairingInFlight();
    set({ accountPairingCache: null });
    if (!user || !navigator.onLine) return;
    try {
      await api.cancelAccountLinks(user.id, generateNonce());
    } catch {
      // Best effort: the link still expires server-side after 5 minutes.
    }
  },

  fetchAccountPairingLink: async (forceRefresh = false) => {
    const user = get().currentUser;
    if (!user) {
      throw new Error(
        "Please sign in first before linking another device."
      );
    }

    const cache = get().accountPairingCache;
    if (
      !forceRefresh &&
      cache &&
      cache.userId === user.id &&
      cache.expiresAt - Date.now() > 1000
    ) {
      return { url: cache.url, expiresAt: cache.expiresAt };
    }

    if (
      !forceRefresh &&
      pairing.inFlight &&
      pairing.inFlight.userId === user.id
    ) {
      return pairing.inFlight.promise;
    }

    const seq = ++pairing.seq;
    const requestPromise = (async () => {
      const url = await get().generateAccountLinkUrl();
      const expiresAt = Date.now() + PAIRING_LINK_TTL_MS;
      if (get().currentUser?.id === user.id && seq === pairing.seq) {
        set({
          accountPairingCache: { userId: user.id, url, expiresAt },
        });
      }
      return { url, expiresAt };
    })();

    pairing.inFlight = { userId: user.id, seq, promise: requestPromise };
    try {
      return await requestPromise;
    } finally {
      if (pairing.inFlight?.seq === seq) {
        pairing.inFlight = null;
      }
    }
  },

  completeAccountLink: async (accountLinkToken) => {
    try {
      const pubJwk = await exportAccountPublicKeyJwk();
      const res = await get().withDeviceChoice((choice) =>
        api.completeAccountLink(accountLinkToken, pubJwk, getDeviceLabel(), choice)
      );
      await get().hydrateRecoveredSession({
        person: res.person,
        groups: res.groups,
        toastMessage: `All groups linked for ${res.person.name}`,
        removedDevice: res.removedDevice,
      });
    } catch (err) {
      get().pushToast(
        err instanceof Error
          ? err.message
          : "Account link expired or invalid",
        isDeviceChoiceCancelled(err) ? "info" : "error"
      );
      throw err;
    }
  },
});
