import { api } from "@/core/apiClient";
import { bindAccountKeyToGroup, clearActiveAccountKeys, exportAccountPublicKeyJwk, forgetAccountKey, generateNonce, getAccountKeyKid, getDeviceLabel, hasAccountKey, restoreAccountKey, stashAccountKey } from "@/core/deviceAuth";
import { clearPersistedQueryCache, invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { clearDraft, clearGuestSecret, readGuestSecret, STORAGE_KEYS, writeGuestSecret } from "@/core/storageConstants";
import type { Group, GroupTokens } from "@/core/types";
import type { StateCreator } from "zustand";
import { getCachedUserGroups, omitGroupSecret, purgeForeignSessionTokens, isTokenForUser, hasTrustedAccountToken, getActiveVerifiedToken, RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE, removedDeviceMessage, restoreHeldChanges } from "@/core/store/helpers";
import { clearPairingInFlight } from "@/core/store/pairing";
import type { AppStore, RememberedAccount, SessionSlice } from "@/core/store/types";
import { dropPushSubscription } from "@/core/store/push";
import { LEGAL_VERSION } from "@/features/legal/legalVersion";

type Get = () => AppStore;
type Set = (partial: Partial<AppStore> | ((s: AppStore) => Partial<AppStore>)) => void;

/** Session fields reset whenever the active account leaves this browser session. */
function signedOutState(s: AppStore): Partial<AppStore> {
  // Only anonymous guest-link secrets survive; an account's tokens go with it.
  const guestTokens: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(s.tokens)) {
    if (tok && !tok.keyRegistered && !tok.personId) guestTokens[gid] = tok;
  }
  return {
    currentUser: null,
    accountKeyTrusted: false,
    accountKeyOwnerEmail: null,
    accountKeyOwnerId: null,
    tokens: guestTokens,
    pendingQueue: [],
    pendingNudgeReads: [],
    conflicts: [],
    pendingApprovalRequest: null,
    approvalStatus: null,
    signInProof: null,
    accountPairingCache: null,
    sentNudgeCooldowns: {},
    activeNav: "dashboard",
    activeGroupId: null,
  };
}

/**
 * Keeps the active account signed in on this browser: its key is stashed per
 * account and its (secret-free) tokens are saved, so switching back is
 * instant. Anything that is not a real, trusted account (a half-finished
 * sign-in, an unowned leftover key) is wiped instead, so the next identity can
 * never inherit or sign with a previous identity's key.
 */
async function rememberActiveAccount(get: Get, set: Set): Promise<void> {
  const st = get();
  const user = st.currentUser;
  const ownerId = user?.id || st.accountKeyOwnerId || null;
  const ownTokens: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(st.tokens)) {
    if (tok?.keyRegistered && ownerId && tok.personId === ownerId) {
      ownTokens[gid] = omitGroupSecret(tok);
    }
  }
  const isRealAccount =
    !!ownerId &&
    (user ? st.accountKeyTrusted || Object.keys(ownTokens).length > 0 : true);
  if (isRealAccount && ownerId) {
    if (await stashAccountKey(ownerId)) {
      const email = user?.email ?? st.accountKeyOwnerEmail ?? "";
      const record: RememberedAccount = {
        id: ownerId,
        name: user?.name || email.split("@")[0] || "Account",
        email,
        ...(user?.upiId !== undefined ? { upiId: user.upiId } : {}),
        accountKeyTrusted: user ? st.accountKeyTrusted : true,
        tokens: ownTokens,
        lastUsedAt: Date.now(),
      };
      set((s) => ({
        rememberedAccounts: { ...s.rememberedAccounts, [ownerId]: record },
      }));
      return;
    }
  }
  await clearActiveAccountKeys(Object.keys(ownTokens));
}

/** Asks the account's trusted devices to approve this device (shared by both sign-in paths). */
async function requestApprovalFor(
  get: Get,
  set: Set,
  resolvedEmail: string,
  pubJwk: JsonWebKey,
  label: string
): Promise<void> {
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
}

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
  rememberedAccounts: {},
  tokens: {},
  signInProof: null,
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

  loginUser: async (name, email, proof) => {
    const prevUser = get().currentUser;
    const prevUserId = prevUser?.id;
    const normalizedEmail = email.trim().toLowerCase();
    const ownerEmail =
      prevUser?.email?.trim().toLowerCase() ??
      get().accountKeyOwnerEmail?.trim().toLowerCase() ??
      null;
    // Another account is active here: remember it (its key stays on this
    // device) and start this identity with a fresh key of its own.
    const isSwitchingDifferentAccount =
      !!prevUser && ownerEmail !== normalizedEmail;
    // A key left over from an older build that belongs to someone else.
    const isLeftoverOtherKey =
      !prevUser && ownerEmail !== normalizedEmail && (await hasAccountKey());

    if (isSwitchingDifferentAccount || isLeftoverOtherKey) {
      await get().switchAccountCleanly();
    }

    const pubJwk = await exportAccountPublicKeyJwk();
    const label = getDeviceLabel();
    const u = await api.createOrFindUser(
      name.trim(),
      email.trim(),
      pubJwk,
      label,
      LEGAL_VERSION,
      proof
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
      // Signing in with an email proof returns the account's group secrets:
      // bind this device's key to each, exactly like an approved device.
      const proofGroups = u.groups ?? [];
      for (const g of proofGroups) {
        await bindAccountKeyToGroup(g.groupId);
        get().setGroupTokens(g.groupId, {
          keyRegistered: true,
          trustedForAccount: true,
          personId: u._id,
        });
      }
      if (u.emailVerified) {
        queryClient.setQueryData(queryKeys.accountEmailVerification(u._id), {
          emailVerified: true,
          emailVerifiedAt: new Date().toISOString(),
        });
      }
      if (proofGroups.length > 0) {
        await invalidateUserGroups(u._id);
        await Promise.all(
          proofGroups.map((g) => invalidateGroupQueries(g.groupId))
        );
      }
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
        signInProof: null,
      });
      return "signed_in";
    }

    // The server did not use the proof up.
    if (proof) set({ signInProof: { email: normalizedEmail, token: proof.emailProofToken } });

    // Email-code fallback while an approval request is already waiting: don't
    // spam the account's devices with a second request.
    if (proof && u.requiresDeviceApproval && get().pendingApprovalRequest) {
      return "needs_approval";
    }
    await requestApprovalFor(get, set, resolvedEmail, pubJwk, label);
    return "needs_approval";
  },

  confirmEmailVerification: async (emailProofToken) => {
    const user = get().currentUser;
    if (!user) throw new Error("Please sign in first.");
    const res = await api.confirmMyEmailVerification(
      emailProofToken,
      user.id,
      generateNonce()
    );
    queryClient.setQueryData(queryKeys.accountEmailVerification(user.id), {
      emailVerified: true,
      emailVerifiedAt: res.emailVerifiedAt ?? new Date().toISOString(),
    });
    // Groups that only invited this email were locked until now (the backend
    // asks for unlock-invited again after verification).
    try {
      const pubJwk = await exportAccountPublicKeyJwk();
      const unlocked = await api.unlockInvitedGroups(
        pubJwk,
        getDeviceLabel(),
        user.id,
        generateNonce()
      );
      for (const g of unlocked.groups) {
        if (!isTokenForUser(get().tokens[g.groupId], user.id, true)) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: user.id,
          });
          void invalidateGroupQueries(g.groupId);
        }
      }
      if (unlocked.removedDevice) {
        get().pushToast(removedDeviceMessage(unlocked.removedDevice), "info");
      }
    } catch {
      // The email is verified either way; the background unlock will retry.
    }
    await invalidateUserGroups(user.id);
    get().pushToast("Email verified", "success");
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
    // "Switch account": the account stays signed in on this browser (its key
    // is remembered), so coming back needs no approval. Use signOutDevice to
    // remove it from a shared device.
    await get().switchAccountCleanly();
    get().pushToast("Signed out", "info");
  },

  startApprovalSignIn: async (email) => {
    const normalizedEmail = email.trim().toLowerCase();
    const prevUser = get().currentUser;
    // Already remembered on this browser: switch instantly, no approval.
    const remembered = Object.values(get().rememberedAccounts).find(
      (a) => a.email.trim().toLowerCase() === normalizedEmail
    );
    if (remembered) {
      await get().switchToRememberedAccount(remembered.id);
      return "signed_in";
    }
    const ownerEmail =
      prevUser?.email?.trim().toLowerCase() ??
      get().accountKeyOwnerEmail?.trim().toLowerCase() ??
      null;
    if (
      (!!prevUser && ownerEmail !== normalizedEmail) ||
      (!prevUser && ownerEmail !== normalizedEmail && (await hasAccountKey()))
    ) {
      await get().switchAccountCleanly();
    }
    const pubJwk = await exportAccountPublicKeyJwk();
    const label = getDeviceLabel();
    set((s) => ({
      // The server never reveals the stored name/id for an existing account
      // here: both are learned once the device is approved.
      currentUser: {
        id: "",
        name: normalizedEmail.split("@")[0],
        email: normalizedEmail,
      },
      accountKeyTrusted: false,
      accountKeyOwnerEmail: normalizedEmail,
      pendingApprovalRequest: null,
      approvalStatus: null,
      ...(s.accountPairingCache ? { accountPairingCache: null } : {}),
    }));
    await requestApprovalFor(get, set, normalizedEmail, pubJwk, label);
    return get().accountKeyTrusted ? "signed_in" : "needs_approval";
  },

  switchToRememberedAccount: async (personId) => {
    const rec = get().rememberedAccounts[personId];
    if (!rec) throw new Error("That account isn't remembered on this device.");
    const current = get().currentUser;
    if (current?.id === personId) return;
    if (current || (await hasAccountKey())) {
      await get().switchAccountCleanly();
    }
    if (!(await restoreAccountKey(personId))) {
      set((s) => {
        const rest = { ...s.rememberedAccounts };
        delete rest[personId];
        return { rememberedAccounts: rest };
      });
      throw new Error("Please sign in to that account again.");
    }
    // Group slots are shared between accounts that belong to the same group:
    // point them back at this account's key.
    for (const gid of Object.keys(rec.tokens)) {
      await bindAccountKeyToGroup(gid);
    }
    set((s) => {
      const rest = { ...s.rememberedAccounts };
      delete rest[personId];
      return {
        rememberedAccounts: rest,
        currentUser: {
          id: rec.id,
          name: rec.name,
          email: rec.email,
          ...(rec.upiId !== undefined ? { upiId: rec.upiId } : {}),
        },
        accountKeyTrusted: rec.accountKeyTrusted,
        accountKeyOwnerEmail: rec.email.trim().toLowerCase(),
        accountKeyOwnerId: rec.id,
        tokens: { ...s.tokens, ...rec.tokens },
      };
    });
    await invalidateUserGroups(rec.id);
    get().pushToast(`Switched to ${rec.name}`, "success");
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
      const [devices, passkeys, codes, recovery, myKid] = await Promise.all([
        api.listAccountDevices(user.id, generateNonce()),
        api.listPasskeys(user.id, generateNonce()),
        api.getRecoveryCodesStatus(user.id, generateNonce()),
        // Unknown counts as none: never promise a way back in that may not be there.
        api.getRecoveryEmail(user.id, generateNonce()).catch(() => null),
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
      if (recovery?.maskedEmail) {
        waysBackIn.push("your recovery email");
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
      throw new Error("You're offline. Reconnect to sign out of this device.");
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
    const st = get();
    const ownerId =
      st.currentUser?.id ||
      st.accountKeyOwnerId ||
      Object.values(st.tokens).find((t) => t?.keyRegistered && t.personId)
        ?.personId ||
      null;
    if (opts?.keyRevoked) {
      // The server already dropped this key (revoked, deleted account, or
      // signed out on purpose): wipe ONLY this account's keys and records.
      const groupIds = Object.entries(st.tokens)
        .filter(([, t]) => t?.keyRegistered && (!ownerId || t.personId === ownerId))
        .map(([gid]) => gid);
      await clearActiveAccountKeys(groupIds);
      if (ownerId) await forgetAccountKey(ownerId);
      set((s) => {
        const rest = { ...s.rememberedAccounts };
        const heldChanges = { ...s.heldChanges };
        if (ownerId) {
          delete rest[ownerId];
          delete heldChanges[ownerId];
        }
        return { ...signedOutState(s), rememberedAccounts: rest, heldChanges };
      });
    } else {
      // Default: keep the account signed in on this browser (key stays,
      // remembered), and stop its push notifications here.
      await dropPushSubscription(ownerId);
      await rememberActiveAccount(get, set);
      set((s) => signedOutState(s));
    }
    await clearPersistedQueryCache();
  },

  updateMyUpiId: async (upiId) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to save your UPI ID.");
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
      throw new Error("You're offline. Reconnect to download your data.");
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
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    get().pushToast("Data export downloaded", "success");
  },

  deleteMyAccount: async ({ confirmEmail, confirmUnsettled }) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to delete your account.");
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

  hydrateRecoveredSession: async ({ person, groups, toastMessage, removedDevice }) => {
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
      signInProof: null,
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
    if (removedDevice) {
      get().pushToast(removedDeviceMessage(removedDevice), "info");
    }
  },
});
