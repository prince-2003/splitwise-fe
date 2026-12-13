import { api } from "@/core/apiClient";
import { bindAccountKeyToGroup, clearAllDeviceKeys, exportAccountPublicKeyJwk, generateNonce, getAccountKeyKid, getDeviceLabel, hasAccountKey } from "@/core/deviceAuth";
import { clearPersistedQueryCache, invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { clearDraft, clearGuestSecret, readGuestSecret, STORAGE_KEYS, writeGuestSecret } from "@/core/storageConstants";
import type { Group, GroupTokens } from "@/core/types";
import type { StateCreator } from "zustand";
import { getCachedUserGroups, purgeForeignSessionTokens, isTokenForUser, hasTrustedAccountToken, getActiveVerifiedToken, RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE } from "@/core/store/helpers";
import { clearPairingInFlight } from "@/core/store/pairing";
import type { AppStore, SessionSlice } from "@/core/store/types";
import { dropPushSubscription, settleWithin } from "@/core/store/push";
import { LEGAL_VERSION } from "@/features/legal/legalVersion";

export const createSessionSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  SessionSlice
> = (set, get) => ({
  currentUser: null,
  accountKeyTrusted: false,
  accountKeyOwnerEmail: null,
  accountKeyOwnerId: null,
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
        return {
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

  loginUser: async (name, email) => {
    const prevUser = get().currentUser;
    const prevUserId = prevUser?.id;
    const normalizedEmail = email.trim().toLowerCase();
    const ownerEmail =
      prevUser?.email?.trim().toLowerCase() ??
      get().accountKeyOwnerEmail?.trim().toLowerCase() ??
      null;
    const isSwitchingDifferentAccount =
      !!ownerEmail && ownerEmail !== normalizedEmail;
    const isOrphanedUnknownKey =
      !ownerEmail &&
      !prevUser &&
      Object.keys(get().tokens).length === 0 &&
      (await hasAccountKey());

    if (isSwitchingDifferentAccount || isOrphanedUnknownKey) {
      await get().switchAccountCleanly();
    }

    const pubJwk = await exportAccountPublicKeyJwk();
    const label = getDeviceLabel();
    const u = await api.createOrFindUser(
      name.trim(),
      email.trim(),
      pubJwk,
      label,
      LEGAL_VERSION
    );
    // POST /users only returns {_id,name,email} when this device's key was
    // attached (new account). For an existing account it returns just
    // `{ keyRegistered: false }`, so the personId is learned later from the
    // approval response. Until then, reuse the id this browser already knew
    // for the SAME email (never another account's), else leave it empty.
    const prevSameEmail =
      !!prevUser &&
      prevUser.email.trim().toLowerCase() === normalizedEmail;
    const resolvedId = u.keyRegistered
      ? u._id
      : prevSameEmail && prevUser
        ? prevUser.id
        : "";
    const resolvedName = u.keyRegistered
      ? u.name
      : prevSameEmail && prevUser
        ? prevUser.name
        : name.trim();
    const resolvedEmail = u.keyRegistered ? u.email : normalizedEmail;
    const switchedAccount = !!prevUserId && prevUserId !== resolvedId;
    if (switchedAccount) {
      await clearPersistedQueryCache();
      clearPairingInFlight();
    }
    // Unknown id (pending approval): keep tokens as-is; foreign ones are
    // purged in applyApprovedGroups once the real personId is known.
    const scopedTokens = resolvedId
      ? purgeForeignSessionTokens(get().tokens, resolvedId)
      : get().tokens;
    const hasExistingTrustedToken =
      !!resolvedId &&
      Object.values(scopedTokens).some(
        (t) =>
          t.personId === resolvedId &&
          !!t.keyRegistered &&
          t.trustedForAccount !== false
      );
    set((s) => ({
      currentUser: {
        id: resolvedId,
        name: resolvedName,
        email: resolvedEmail,
        ...(u.keyRegistered && u.upiId !== undefined
          ? { upiId: u.upiId }
          : prevSameEmail && prevUser?.upiId !== undefined
            ? { upiId: prevUser.upiId }
            : {}),
      },
      accountKeyTrusted: !!u.keyRegistered || hasExistingTrustedToken,
      accountKeyOwnerEmail: resolvedEmail.trim().toLowerCase(),
      tokens: scopedTokens,
      ...(s.accountPairingCache && s.accountPairingCache.userId !== resolvedId
        ? { accountPairingCache: null }
        : {}),
      ...(switchedAccount
        ? {
            pendingQueue: [],
            pendingNudgeReads: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            accountPairingCache: null,
            sentNudgeCooldowns: {},
            activeNav: "dashboard" as const,
            activeGroupId: null,
          }
        : {}),
    }));
    get().pushToast(`Signed in as ${resolvedName}`, "success");

    if (u.keyRegistered) {
      try {
        await queryClient.fetchQuery({
          queryKey: queryKeys.userGroups(u._id),
          queryFn: () => api.getUserGroups(u._id, generateNonce()),
        });
      } catch {
        // Non-blocking
      }
      set({
        pendingApprovalRequest: null,
        approvalStatus: null,
      });
      return;
    }

    try {
      const res = await api.requestDeviceApproval(resolvedEmail, pubJwk, label);
      if (res.requiresApproval && res.requestId && res.code) {
        set({
          accountKeyTrusted: false,
          pendingApprovalRequest: {
            requestId: res.requestId,
            code: res.code,
            pollToken: res.pollToken,
          },
          approvalStatus: "waiting",
        });
      } else if (res.alreadyRegistered) {
        const knownId = res.personId || get().currentUser?.id || "";
        set((s) => ({
          accountKeyTrusted: true,
          accountKeyOwnerEmail:
            s.currentUser?.email?.trim().toLowerCase() ?? null,
          ...(s.currentUser && knownId && s.currentUser.id !== knownId
            ? {
                currentUser: { ...s.currentUser, id: knownId },
                tokens: purgeForeignSessionTokens(s.tokens, knownId),
              }
            : {}),
        }));
        if (knownId) {
          await queryClient.fetchQuery({
            queryKey: queryKeys.userGroups(knownId),
            queryFn: () => api.getUserGroups(knownId, generateNonce()),
          });
        }
      } else if (res.hasRegisteredDevices === false) {
        set({
          accountKeyTrusted: false,
          pendingApprovalRequest: null,
          approvalStatus: "no_device",
        });
      }
    } catch {
      // Non-blocking: never fail sign-in if approval request fails
    }
  },

  renameCurrentUser: async (name) => {
    const user = get().currentUser;
    if (!user) return;
    const rawGroups = getCachedUserGroups(user.id);
    const mappedGroups: Group[] = rawGroups.map((g) => ({
      id: g._id,
      name: g.name,
      category: g.category || "trip",
      memberIds: g.members.map((m) => m._id),
    }));
    // Person.name is account-wide, so the backend requires an account-trusted key
    // (group-only claim/recovery keys get 403). Never sign the rename with one.
    const tokens = get().tokens;
    if (
      !hasTrustedAccountToken(tokens, user.id, true, get().accountKeyTrusted)
    ) {
      get().pushToast(RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE, "error");
      return;
    }
    const trustedTokens: Record<string, GroupTokens> = {};
    for (const [gid, tok] of Object.entries(tokens)) {
      if (tok && tok.trustedForAccount !== false) trustedTokens[gid] = tok;
    }
    const entry = getActiveVerifiedToken(
      mappedGroups,
      trustedTokens,
      user.id
    );
    if (!entry) {
      get().pushToast(
        "Join or create a group first before updating your name.",
        "error"
      );
      return;
    }
    const [groupId, t] = entry;
    const personId = t.personId || user.id;
    const updated = await api.updateMyName(
      groupId,
      name.trim(),
      personId,
      generateNonce()
    );
    set((s) => ({
      currentUser: s.currentUser
        ? { ...s.currentUser, name: updated.name }
        : null,
    }));
    await Promise.all([
      invalidateUserGroups(user.id),
      invalidateGroupQueries(groupId),
    ]);
    get().pushToast(`Name updated to ${updated.name}`, "success");
  },

  logoutUser: async () => {
    clearPairingInFlight();
    const signedOutId = get().currentUser?.id || null;
    // The key stays (remembered device), but notifications must stop.
    await dropPushSubscription(signedOutId);
    set((s) => {
      const retainedTokens: Record<string, GroupTokens> = {};
      for (const [gid, tok] of Object.entries(s.tokens)) {
        if (tok && tok.keyRegistered && tok.personId) {
          retainedTokens[gid] = tok;
        }
      }
      const preservedOwnerEmail =
        s.currentUser?.email?.trim().toLowerCase() ??
        s.accountKeyOwnerEmail ??
        null;
      return {
        currentUser: null,
        accountKeyTrusted: false,
        accountKeyOwnerEmail: preservedOwnerEmail,
        accountKeyOwnerId: signedOutId ?? s.accountKeyOwnerId,
        tokens: retainedTokens,
        pendingQueue: [],
        pendingNudgeReads: [],
        conflicts: [],
        pendingApprovalRequest: null,
        approvalStatus: null,
        accountPairingCache: null,
        sentNudgeCooldowns: {},
        activeNav: "dashboard",
        activeGroupId: null,
      };
    });
    await clearPersistedQueryCache();
    get().pushToast("Signed out", "info");
  },

  getSignOutOptions: async () => {
    const user = get().currentUser;
    if (!user) return { mode: "unavailable", reason: "error" };
    if (!navigator.onLine) return { mode: "unavailable", reason: "offline" };
    const keyReady = await hasAccountKey();
    if (
      !hasTrustedAccountToken(
        get().tokens,
        user.id,
        keyReady,
        get().accountKeyTrusted
      )
    ) {
      return { mode: "unavailable", reason: "limited" };
    }
    try {
      const [devices, passkeys, codes, myKid] = await Promise.all([
        api.listAccountDevices(user.id, generateNonce()),
        api.listPasskeys(user.id, generateNonce()),
        api.getRecoveryCodesStatus(user.id, generateNonce()),
        getAccountKeyKid(),
      ]);
      const waysBackIn: string[] = [];
      if (devices.some((d) => d.kid !== myKid)) {
        waysBackIn.push("another signed-in device");
      }
      if ((passkeys.count ?? passkeys.passkeys?.length ?? 0) > 0) {
        waysBackIn.push("a passkey");
      }
      if (codes.hasCodes && (codes.remainingCount ?? 0) > 0) {
        waysBackIn.push("a backup code");
      }
      return waysBackIn.length > 0
        ? { mode: "full", waysBackIn }
        : { mode: "no_recovery" };
    } catch {
      return { mode: "unavailable", reason: "error" };
    }
  },

  signOutDevice: async () => {
    const user = get().currentUser;
    if (!user) return;
    if (!navigator.onLine) {
      throw new Error("You're offline — reconnect to sign out of this device.");
    }
    const kid = await getAccountKeyKid();
    if (!kid) {
      throw new Error("Could not find this device's key. Try again.");
    }
    // Kill any live pairing link while this key can still sign requests.
    await get().cancelAccountPairingLink();
    await dropPushSubscription(user.id);
    // Revoke this device's key on the server, so the stored key can never
    // be used to sign back in from this browser.
    await api.revokeAccountDevice(kid, user.id, generateNonce());
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
    clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
    clearDraft(STORAGE_KEYS.DRAFT_GROUP);
    try {
      sessionStorage.removeItem(STORAGE_KEYS.GUEST_SECRETS);
    } catch {
      // Ignore storage errors
    }
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Signed out of this device", "info");
  },

  switchAccountCleanly: async (opts) => {
    clearPairingInFlight();
    if (!opts?.keyRevoked) {
      // The key is about to be deleted from this browser. Revoke it first
      // (while it can still sign) so the old account doesn't keep a dead device.
      const st = get();
      const ownerId =
        st.currentUser?.id ||
        st.accountKeyOwnerId ||
        Object.values(st.tokens).find((t) => t?.keyRegistered && t.personId)
          ?.personId ||
        null;
      await dropPushSubscription(ownerId);
      if (ownerId && navigator.onLine) {
        const kid = await settleWithin(getAccountKeyKid(), 2000);
        if (kid) {
          await settleWithin(
            api.revokeAccountDevice(kid, ownerId, generateNonce()),
            5000
          );
        }
      }
    }
    set({
      currentUser: null,
      accountKeyTrusted: false,
      accountKeyOwnerEmail: null,
      accountKeyOwnerId: null,
      tokens: {},
      pendingQueue: [],
      pendingNudgeReads: [],
      conflicts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
      accountPairingCache: null,
      sentNudgeCooldowns: {},
      activeNav: "dashboard",
      activeGroupId: null,
    });
    await clearPersistedQueryCache();
    await clearAllDeviceKeys();
  },

  updateMyUpiId: async (upiId) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to save your UPI ID.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    const normalized = upiId?.trim() || "";
    const updated = await api.updateMyUpiId(
      normalized,
      user.id,
      generateNonce()
    );
    set((s) => ({
      currentUser: s.currentUser
        ? { ...s.currentUser, upiId: updated.upiId }
        : null,
    }));
    await Promise.all([
      invalidateUserGroups(user.id),
      queryClient.invalidateQueries({ queryKey: ["group"] }),
    ]);
    get().pushToast(
      updated.upiId ? "UPI ID saved" : "UPI ID removed",
      "success"
    );
  },

  exportMyData: async () => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to download your data.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    const data = await api.exportMyData(user.id, generateNonce());
    const d = new Date();
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `splitr-export-${ymd}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      URL.revokeObjectURL(url);
    }
    get().pushToast("Data export downloaded", "success");
  },

  deleteMyAccount: async ({ confirmEmail, confirmUnsettled }) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to delete your account.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    await api.deleteMyAccount(
      { confirmEmail, confirmUnsettled },
      user.id,
      generateNonce()
    );
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Account permanently deleted", "info");
  },

  handleAccountDeleted: async () => {
    const hadSession =
      Boolean(get().currentUser) || Object.keys(get().tokens).length > 0;
    if (!hadSession) return;
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Your account has been permanently deleted.", "info");
  },

  handleGroupKicked: (groupId) => {
    const userId = get().currentUser?.id;
    set((s) => {
      const nextTokens = { ...s.tokens };
      delete nextTokens[groupId];
      const kickedActive =
        s.activeNav === "group" && s.activeGroupId === groupId;
      return {
        pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
        tokens: nextTokens,
        ...(kickedActive
          ? { activeNav: "dashboard" as const, activeGroupId: null }
          : {}),
      };
    });
    queryClient.removeQueries({ queryKey: ["group", groupId] });
    void invalidateUserGroups(userId);
    get().pushToast("You were removed from this group", "info");
  },

  hydrateRecoveredSession: async ({ person, groups, toastMessage }) => {
    const prevUserId = get().currentUser?.id;
    const switchedAccount = !!prevUserId && prevUserId !== person._id;
    const hasForeignTokens = Object.values(get().tokens).some(
      (t) => !!t.personId && t.personId !== person._id
    );
    if (switchedAccount || hasForeignTokens) {
      await clearPersistedQueryCache();
      clearPairingInFlight();
    }
    set((s) => ({
      currentUser: {
        id: person._id,
        name: person.name,
        email: person.email,
      },
      accountKeyTrusted: true,
      accountKeyOwnerEmail: person.email.trim().toLowerCase(),
      pendingApprovalRequest: null,
      approvalStatus: null,
      tokens: purgeForeignSessionTokens(s.tokens, person._id),
      ...(s.accountPairingCache &&
      s.accountPairingCache.userId !== person._id
        ? { accountPairingCache: null }
        : {}),
      ...(switchedAccount
        ? {
            pendingQueue: [],
            pendingNudgeReads: [],
            conflicts: [],
            accountPairingCache: null,
            sentNudgeCooldowns: {},
            activeNav: "dashboard" as const,
            activeGroupId: null,
          }
        : {}),
    }));
    for (const g of groups) {
      await bindAccountKeyToGroup(g.groupId);
      get().setGroupTokens(g.groupId, {
        keyRegistered: true,
        trustedForAccount: true,
        personId: person._id,
      });
    }
    await invalidateUserGroups(person._id);
    await Promise.all(
      groups.map((g) => invalidateGroupQueries(g.groupId))
    );
    if (toastMessage) {
      get().pushToast(toastMessage, "success");
    }
  },
});
