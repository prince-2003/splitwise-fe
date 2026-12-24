import {
  api,
  ApiError,
  describeEmailError,
  emailErrorInfo,
  getEmailErrorCode,
  type RawGroupDetail,
} from "@/lib/api";
import { isDeviceChoiceCancelled } from "@/domain/deviceLimit";
import {
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
  hasAccountKey,
  prepareGroupKeyForRegistration,
} from "@/lib/deviceAuth";
import {
  clearPersistedQueryCache,
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { readGuestSecret } from "@/lib/storageConstants";
import type { Person } from "@/domain/types";
import type { StateCreator } from "zustand";
import {
  isNetworkError,
  purgeForeignSessionTokens,
  isTokenForUser,
  removedDeviceMessage,
} from "@/store/helpers";
import { clearPairingInFlight } from "@/store/pairing";
import type { Get, Set } from "@/store/session/shared";
import type { AppStore, GroupsSlice } from "@/store/types";
import { JOIN_NEEDS_SIGN_IN, readPendingJoin, writePendingJoin } from "@/store/groups/shared";

/** Signs this device in with a device link or, with the emailed code's proof, an owner's recovery link. */
async function completeLink(
  get: Get,
  set: Set,
  groupId: string,
  linkToken: string,
  groupSecret: string,
  emailProofToken?: string
): Promise<void> {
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
      groupSecret,
      pubJwk,
      getDeviceLabel(),
      choice,
      emailProofToken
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
}

export const createInviteActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    GroupsSlice,
    | "pendingClaim"
    | "setPendingClaim"
    | "pendingJoinGroupId"
    | "setPendingJoinGroupId"
    | "completeClaim"
    | "openInviteGroup"
    | "joinGroupViaInvite"
  >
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
    if (claim.linkToken !== undefined) {
      await completeLink(get, set, claim.groupId, claim.linkToken, secret, opts.emailProofToken);
      set({ pendingClaim: null });
      await get().openInviteGroup(claim.groupId);
      return;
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
    const send = (identity: Parameters<typeof api.claimMemberToken>[5]) =>
      api.claimMemberToken(claim.groupId, claim.claimToken, secret, pubJwk, getDeviceLabel(), identity);
    const res = await (signed
      ? send({ signedAs: { personId: user!.id, nonce: generateNonce() } })
      : get().withDeviceChoice((choice) =>
          send({
            emailProofToken: opts.emailProofToken,
            replaceExistingDevices: opts.replaceExistingDevices,
            ...choice,
          })
        ));
    const person = res.person;
    if (!person) throw new Error("Could not accept this invite.");
    const groups = res.groups?.length
      ? res.groups
      : [{ groupId: claim.groupId, groupSecret: secret }];
    await get().hydrateRecoveredSession({
      person,
      groups,
      toastMessage: "Invite accepted. You're ready to go",
      askAboutOldDevice: !signed,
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
          await completeLink(get, set, groupId, linkToken, activeSecret);
        } catch (err) {
          const info = emailErrorInfo(err);
          if (info?.code === "LINK_REQUIRES_EMAIL_VERIFICATION" && info.maskedEmail) {
            // The group owner made this link: the sheet asks for the emailed code first.
            get().setGroupTokens(groupId, { groupSecret: activeSecret });
            set({ pendingClaim: { groupId, linkToken, maskedEmail: info.maskedEmail } });
            return true;
          }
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
});
