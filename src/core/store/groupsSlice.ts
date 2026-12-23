import { api, ApiError, describeEmailError, getEmailErrorCode, type RawGroupDetail, type RawUserGroup } from "@/core/apiClient";
import { copyToClipboard } from "@/core/clipboard";
import { isDeviceChoiceCancelled } from "@/core/deviceLimit";
import { formatLinkExpiry } from "@/core/inviteExpiry";
import { bindAccountKeyToGroup, exportAccountPublicKeyJwk, generateNonce, getDeviceLabel, hasAccountKey, prepareGroupKeyForRegistration, syncGroupKeyToAccount } from "@/core/deviceAuth";
import { clearPersistedQueryCache, invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { readGuestSecret } from "@/core/storageConstants";
import type { Person } from "@/core/types";
import type { StateCreator } from "zustand";
import { isNetworkError, getCachedUserGroups, purgeForeignSessionTokens, isTokenForUser, hasTrustedAccountToken, removedDeviceMessage } from "@/core/store/helpers";
import { clearPairingInFlight } from "@/core/store/pairing";
import type { AppStore, GroupsSlice } from "@/core/store/types";

const directGroupInFlight = new Map<string, Promise<string>>();

/** Error `code` thrown by joinGroupViaInvite when another account must sign in first. */
export const JOIN_NEEDS_SIGN_IN = "JOIN_NEEDS_SIGN_IN";

const PENDING_JOIN_KEY = "splitr:pending-join:v1";

// Only the group id is kept (the invite secret is already a guest secret in
// sessionStorage), so the join can resume after signing in; cleared after use.
function readPendingJoin(): string | null {
  try {
    return sessionStorage.getItem(PENDING_JOIN_KEY);
  } catch {
    return null;
  }
}

function writePendingJoin(groupId: string | null): void {
  try {
    if (groupId) sessionStorage.setItem(PENDING_JOIN_KEY, groupId);
    else sessionStorage.removeItem(PENDING_JOIN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const createGroupsSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  GroupsSlice
> = (set, get) => ({
  pendingClaim: null,
  setPendingClaim: (claim) => set({ pendingClaim: claim }),

  pendingJoinGroupId: readPendingJoin(),
  setPendingJoinGroupId: (groupId) => {
    writePendingJoin(groupId);
    set({ pendingJoinGroupId: groupId });
  },

  completeClaim: async (opts = {}) => {
    const claim = get().pendingClaim;
    if (!claim) throw new Error("This invite is no longer available.");
    const secret =
      get().tokens[claim.groupId]?.groupSecret || readGuestSecret(claim.groupId);
    if (!secret) throw new Error("Please open the invite link again.");
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to accept this invite.");
    }

    const user = get().currentUser;
    // A trusted account key signs the claim (body key = signing key). Any
    // other device must prove the invitee's inbox with an email code, and
    // must not carry another identity's key into this claim.
    const signed = !!user?.id && get().accountKeyTrusted;
    if (!signed) {
      if (!opts.emailProofToken) {
        throw new Error("Confirm the invited email with a code to accept this invite.");
      }
      if (user) await get().switchAccountCleanly();
    }
    const pubJwk = await exportAccountPublicKeyJwk();
    const res = await api.claimMemberToken(
      claim.groupId,
      claim.claimToken,
      secret,
      pubJwk,
      getDeviceLabel(),
      {
        ...(signed
          ? { signedAs: { personId: user!.id, nonce: generateNonce() } }
          : {
              emailProofToken: opts.emailProofToken,
              replaceExistingDevices: opts.replaceExistingDevices,
            }),
      }
    );
    const person = res.person;
    if (!person) throw new Error("Could not accept this invite.");
    const groups = res.groups?.length
      ? res.groups
      : [{ groupId: claim.groupId, groupSecret: secret }];
    await get().hydrateRecoveredSession({
      person,
      groups,
      toastMessage: "Invite accepted. You're ready to go",
    });
    if (signed && user?.upiId !== undefined) {
      set((s) =>
        s.currentUser
          ? { currentUser: { ...s.currentUser, upiId: user.upiId } }
          : {}
      );
    }
    if (res.emailVerified) {
      queryClient.setQueryData(queryKeys.accountEmailVerification(person._id), {
        emailVerified: true,
        emailVerifiedAt: new Date().toISOString(),
      });
    }
    set({
      pendingClaim: null,
      activeNav: "group",
      activeGroupId: claim.groupId,
    });
  },

  openInviteGroup: async (groupId, groupSecret, claimToken, linkToken) => {
    if (!navigator.onLine) {
      if (groupSecret && !claimToken && !linkToken) {
        get().setGroupTokens(groupId, { groupSecret });
      }
      set({ activeNav: "group", activeGroupId: groupId });
      return false;
    }
    try {
      const existingTok = get().tokens[groupId];
      const curUserId = get().currentUser?.id;
      const storedGuestSecret =
        existingTok?.groupSecret || readGuestSecret(groupId);
      const activeSecret =
        groupSecret ||
        (isTokenForUser(existingTok, curUserId) ||
        (!existingTok?.keyRegistered && !existingTok?.personId)
          ? storedGuestSecret
          : undefined);
      let claimedPersonId: string | undefined;

      if (linkToken && activeSecret) {
        try {
          const prevUserId = get().currentUser?.id;
          // A recovery link signs in as the member it was made for: never let
          // it reuse the key of the account that is active here.
          if (get().currentUser && get().accountKeyTrusted) {
            await get().switchAccountCleanly();
          }
          const pubJwk = await prepareGroupKeyForRegistration(groupId);
          const linked = await get().withDeviceChoice((choice) =>
            api.completeDeviceLink(
              groupId,
              linkToken,
              activeSecret,
              pubJwk,
              getDeviceLabel(),
              choice
            )
          );
          const switchedAccount = !!prevUserId && prevUserId !== linked.person._id;
          if (switchedAccount) {
            await clearPersistedQueryCache();
            clearPairingInFlight();
          }
          set((s) => ({
            currentUser: {
              id: linked.person._id,
              name: linked.person.name,
              email: linked.person.email,
            },
            accountKeyTrusted: linked.trustedForAccount ?? false,
            accountKeyOwnerEmail: linked.person.email.trim().toLowerCase(),
            ...(s.accountPairingCache &&
            s.accountPairingCache.userId !== linked.person._id
              ? { accountPairingCache: null }
              : {}),
            ...(switchedAccount
              ? {
                  tokens: purgeForeignSessionTokens(s.tokens, linked.person._id),
                  pendingQueue: [],
                  pendingNudgeReads: [],
                  conflicts: [],
                  pendingApprovalRequest: null,
                  approvalStatus: null,
                  accountPairingCache: null,
                  sentNudgeCooldowns: {},
                }
              : {}),
          }));
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            trustedForAccount: linked.trustedForAccount ?? false,
            personId: linked.personId,
          });
          get().pushToast(
            `Device linked as ${linked.person.name}`,
            "success"
          );
          if (linked.removedDevice) {
            get().pushToast(removedDeviceMessage(linked.removedDevice), "info");
          }
        } catch (err) {
          get().pushToast(
            err instanceof Error
              ? err.message
              : "Device link expired or invalid",
            isDeviceChoiceCancelled(err) ? "info" : "error"
          );
          return false;
        }
      } else if (claimToken && activeSecret) {
        // A claim link only says WHICH seat: show who it is for, then the
        // claim sheet proves identity (signed, or email code).
        let preview: Awaited<ReturnType<typeof api.previewClaim>> | null = null;
        try {
          preview = await api.previewClaim(groupId, claimToken, activeSecret);
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) {
            get().pushToast(
              err instanceof Error
                ? err.message
                : "Invite link already used or invalid",
              "error"
            );
            return false;
          }
          // 404: backend predates claim previews, keep the old unsigned claim.
        }
        if (preview) {
          get().setGroupTokens(groupId, { groupSecret: activeSecret });
          set({
            pendingClaim: {
              groupId,
              claimToken,
              maskedEmail: preview.maskedEmail,
              inviteeName: preview.name,
            },
          });
          return true;
        }
        try {
          const prevUserId = get().currentUser?.id;
          const pubJwk = await prepareGroupKeyForRegistration(groupId);
          const claimed = await api.claimMemberToken(
            groupId,
            claimToken,
            activeSecret,
            pubJwk,
            getDeviceLabel()
          );
          claimedPersonId = claimed.personId;
          const switchedAccount =
            !!prevUserId && prevUserId !== claimed.personId;
          if (switchedAccount) {
            await clearPersistedQueryCache();
            clearPairingInFlight();
          }
          const claimedPerson = claimed.person;
          if (claimedPerson) {
            set((s) => ({
              currentUser: {
                id: claimedPerson._id,
                name: claimedPerson.name,
                email: claimedPerson.email,
              },
              accountKeyTrusted: claimed.trustedForAccount ?? true,
              accountKeyOwnerEmail: claimedPerson.email.trim().toLowerCase(),
              ...(s.accountPairingCache &&
              s.accountPairingCache.userId !== claimedPerson._id
                ? { accountPairingCache: null }
                : {}),
              ...(switchedAccount
                ? {
                    tokens: purgeForeignSessionTokens(s.tokens, claimedPerson._id),
                    pendingQueue: [],
                    pendingNudgeReads: [],
                    conflicts: [],
                    pendingApprovalRequest: null,
                    approvalStatus: null,
                    accountPairingCache: null,
                  }
                : {}),
            }));
          } else if (switchedAccount) {
            set((s) => ({
              tokens: purgeForeignSessionTokens(s.tokens, claimed.personId),
              pendingQueue: [],
              pendingNudgeReads: [],
              conflicts: [],
              pendingApprovalRequest: null,
              approvalStatus: null,
              accountPairingCache: null,
            }));
          }
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            trustedForAccount: claimed.trustedForAccount ?? true,
            personId: claimed.personId,
          });
          get().pushToast("Invite accepted. You're ready to go", "success");
        } catch (err) {
          get().pushToast(
            err instanceof Error
              ? err.message
              : "Invite link already used or invalid",
            "error"
          );
          return false;
        }
      } else if (groupSecret) {
        get().setGroupTokens(groupId, { groupSecret });
      }

      const latestTok = get().tokens[groupId];
      const personId = latestTok?.personId || get().currentUser?.id;
      const isRegistered = !!(latestTok?.keyRegistered && personId);

      const detail = await api.getGroup(
        groupId,
        isRegistered
          ? { personId, nonce: generateNonce() }
          : { groupSecret: activeSecret }
      );
      queryClient.setQueryData(queryKeys.groupDetail(groupId), detail);

      if (claimedPersonId && !get().currentUser?.email) {
        const claimedMember = detail.members.find(
          (m) => m._id === claimedPersonId
        );
        if (claimedMember) {
          set({
            currentUser: {
              id: claimedMember._id,
              name: claimedMember.name,
              email: claimedMember.email || "",
            },
          });
        }
      }

      const resolvedUserId = get().currentUser?.id || claimedPersonId;
      if (isRegistered) {
        await Promise.all([
          invalidateUserGroups(resolvedUserId),
          invalidateGroupQueries(groupId),
        ]);
      }

      set({ activeNav: "group", activeGroupId: groupId });
      return true;
    } catch (err) {
      if (!isNetworkError(err)) {
        get().pushToast(
          err instanceof Error ? err.message : "Could not load group",
          "error"
        );
      }
      return false;
    }
  },

  joinGroupViaInvite: async (groupId, name, email) => {
    const secret =
      get().tokens[groupId]?.groupSecret || readGuestSecret(groupId);
    if (!secret) {
      throw new Error("Please open the group using a valid invite link.");
    }
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const cachedDetail = queryClient.getQueryData<RawGroupDetail>(
      queryKeys.groupDetail(groupId)
    );
    if (cachedDetail) {
      const dup = cachedDetail.members.find(
        (m) =>
          m.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
          // Without an email (guest view) it may be your own seat; the server decides.
          Boolean(m.email) &&
          m.email?.trim().toLowerCase() !== trimmedEmail.toLowerCase()
      );
      if (dup) {
        throw new Error(
          `A member named "${trimmedName}" is already in this group. Please use a distinct name.`
        );
      }
    }

    // Joining is always signed by an account that is already signed in on
    // this device: no more anonymous guest seats.
    const me = get().currentUser;
    if (!me?.id || !get().accountKeyTrusted || !(await hasAccountKey())) {
      throw new Error("Sign in to Splitr first, then join this group.");
    }
    const pubJwk = await prepareGroupKeyForRegistration(groupId);
    let joined: Awaited<ReturnType<typeof api.joinGroup>>;
    try {
      joined = await api.joinGroup(
        groupId,
        {
          name: trimmedName,
          email: trimmedEmail,
          publicKeyJwk: pubJwk,
          deviceLabel: getDeviceLabel(),
        },
        secret,
        { personId: me.id, nonce: generateNonce() }
      );
    } catch (err) {
      // The email belongs to a different account than the signed-in one.
      const code = getEmailErrorCode(err);
      if (code === "JOIN_ACCOUNT_MISMATCH" || code === "EMAIL_IN_USE") {
        throw Object.assign(new Error(describeEmailError(err)), {
          code: JOIN_NEEDS_SIGN_IN,
        });
      }
      throw err;
    }

    const personId = joined.personId || joined.person?._id;
    if (!personId) {
      throw new Error("Could not join group.");
    }

    const userObj: Person = joined.person
      ? {
          id: joined.person._id,
          name: joined.person.name,
          email: joined.person.email,
        }
      : { id: personId, name: trimmedName, email: trimmedEmail };

    const prevUserId = get().currentUser?.id;
    const switchedAccount = !!prevUserId && prevUserId !== personId;
    if (switchedAccount) {
      await clearPersistedQueryCache();
    }
    set((s) => ({
      currentUser: userObj,
      accountKeyTrusted: joined.trustedForAccount ?? true,
      accountKeyOwnerEmail: userObj.email.trim().toLowerCase(),
      ...(switchedAccount
        ? {
            tokens: purgeForeignSessionTokens(s.tokens, personId),
            pendingQueue: [],
            pendingNudgeReads: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            sentNudgeCooldowns: {},
          }
        : {}),
    }));
    get().setGroupTokens(groupId, {
      keyRegistered: true,
      trustedForAccount: joined.trustedForAccount ?? true,
      personId,
    });

    await Promise.all([
      invalidateUserGroups(personId),
      invalidateGroupQueries(groupId),
    ]);
    set({ activeNav: "group", activeGroupId: groupId });
    get().pushToast(`Joined group as ${userObj.name}`, "success");
  },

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
