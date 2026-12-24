import { hasNoDeviceLeft } from "@/lib/noDeviceHint";
import type { OneMoreStep } from "@/contract";
import type { DeviceChoice } from "@/domain/deviceLimit";
import { api } from "@/lib/api";
import {
  bindAccountKeyToGroup,
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
  hasAccountKey,
  restoreAccountKey,
} from "@/lib/deviceAuth";
import {
  clearPersistedQueryCache,
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { Group, GroupTokens } from "@/domain/types";
import type { StateCreator } from "zustand";
import {
  getCachedUserGroups,
  purgeForeignSessionTokens,
  isTokenForUser,
  hasTrustedAccountToken,
  getActiveVerifiedToken,
  RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE,
  removedDeviceMessage,
} from "@/store/helpers";
import { clearPairingInFlight } from "@/store/pairing";
import type { AppStore, SessionSlice } from "@/store/types";
import { LEGAL_VERSION } from "@/domain/legalVersion";
import { requestApprovalFor } from "@/store/session/shared";

/** For a server that does not say what the account has: offer every step. */
const ANY_STEP: OneMoreStep = { passkey: true, backupCode: true, recoveryEmail: true, otherDevice: true };

export const createSignInActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    SessionSlice,
    | "loginUser"
    | "confirmEmailVerification"
    | "renameCurrentUser"
    | "logoutUser"
    | "startApprovalSignIn"
    | "switchToRememberedAccount"
    | "hydrateRecoveredSession"
  >
> = (set, get) => ({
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
    const signIn = (sent?: typeof proof & DeviceChoice) =>
      api.createOrFindUser(name.trim(), email.trim(), pubJwk, label, LEGAL_VERSION, sent);
    const u = await (proof
      ? get().withDeviceChoice((choice) => signIn({ ...proof, ...choice }))
      : signIn());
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

    if (u.keyRegistered) {
      get().pushToast(`Signed in as ${resolvedName}`, "success");
      if (u.removedDevice) get().pushToast(removedDeviceMessage(u.removedDevice), "info");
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
        oneMoreStep: null,
        askAboutOldDevice: !!proof && !u.created,
      });
      return "signed_in";
    }

    // The code was right, but the account is protected. Its devices are only asked if that is what
    // the user picks next.
    if (proof && u.requiresDeviceApproval) {
      set({ oneMoreStep: u.oneMoreStep ?? ANY_STEP });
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

  startApprovalSignIn: async (email, oneMoreStep) => {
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
    const noDeviceLeft = !oneMoreStep && (await hasNoDeviceLeft(normalizedEmail));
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
      approvalStatus: oneMoreStep || noDeviceLeft ? null : "waiting",
      oneMoreStep: oneMoreStep ?? null,
      noDeviceLeft,
      ...(s.accountPairingCache ? { accountPairingCache: null } : {}),
    }));
    if (oneMoreStep || noDeviceLeft) return "needs_approval";
    await requestApprovalFor(get, set, normalizedEmail, pubJwk, label);
    // Could not ask: the screen offers to try again.
    if (!get().pendingApprovalRequest && get().approvalStatus === "waiting") {
      set({ approvalStatus: null });
    }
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

  hydrateRecoveredSession: async ({
    person,
    groups,
    toastMessage,
    removedDevice,
    askAboutOldDevice = false,
  }) => {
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
      oneMoreStep: null,
      askAboutOldDevice,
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
