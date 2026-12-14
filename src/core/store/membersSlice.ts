import { api, describeEmailError, getEmailErrorCode, type RawGroupDetail, type RawUserGroup } from "@/core/apiClient";
import { copyToClipboard } from "@/core/clipboard";
import { formatLinkExpiry } from "@/core/inviteExpiry";
import { generateNonce } from "@/core/deviceAuth";
import { invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { readGuestSecret } from "@/core/storageConstants";
import type { StateCreator } from "zustand";
import { getCachedUserGroups, isTokenForUser } from "@/core/store/helpers";
import type { AppStore, MembersSlice } from "@/core/store/types";

export const createMembersSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  MembersSlice
> = (set, get) => ({
  addMemberToGroup: async (groupId, name, email) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Please open or join this group first to add members.",
        "error"
      );
      throw new Error("Please join this group first.");
    }
    const meId = get().currentUser?.id;
    const cachedGroup =
      (meId
        ? getCachedUserGroups(meId).find((g) => g?._id === groupId)
        : undefined) ??
      queryClient.getQueryData<RawGroupDetail>(
        queryKeys.groupDetail(groupId)
      );
    const wasDirect = Boolean(
      cachedGroup &&
        (cachedGroup.isDirect ??
          (cachedGroup.category === "default" &&
            cachedGroup.members?.length === 2))
    );
    const res = await api.addMemberToGroup(
      groupId,
      { name: name.trim(), email: email.trim() },
      personId,
      generateNonce()
    );
    if (wasDirect) {
      // The server converted the 1:1 ledger into a normal group: move it out of the
      // 1:1 lists immediately (the refetch below brings the authoritative shape).
      const patch = (g: RawUserGroup | RawGroupDetail) => ({
        ...g,
        isDirect: false,
        ...(res.group?.name ? { name: res.group.name } : {}),
        ...(res.group?.owner ? { owner: res.group.owner } : {}),
      });
      if (meId) {
        queryClient.setQueryData<RawUserGroup[]>(
          queryKeys.userGroups(meId),
          (prev) =>
            Array.isArray(prev)
              ? prev.map((g) => (g._id === groupId ? patch(g) : g))
              : prev
        );
      }
      queryClient.setQueryData<RawGroupDetail>(
        queryKeys.groupDetail(groupId),
        (prev) => (prev ? patch(prev) : prev)
      );
      set({ activeNav: "group", activeGroupId: groupId });
    }
    await Promise.all([
      invalidateGroupQueries(groupId),
      invalidateUserGroups(meId),
    ]);
    if (res.claimToken) {
      let secret: string | undefined;
      try {
        const inv = await api.getInviteSecret(
          groupId,
          personId,
          generateNonce()
        );
        secret = inv.groupSecret;
      } catch {
        // Ignore if invite secret unavailable
      }
      if (secret) {
        const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${secret}&claim=${res.claimToken}`;
        const copied = await copyToClipboard(personalUrl);
        const expiry = formatLinkExpiry(res.claimTokenExpiresAt);
        get().pushToast(
          copied
            ? `${name} added — personal invite link copied${expiry ? ` (${expiry.toLowerCase()})` : ""}`
            : `${name} added to group`,
          "success"
        );
        return;
      }
    }
    get().pushToast(
      wasDirect
        ? `${name} added — your 1:1 is now a group`
        : `${name} added to group`,
      "success"
    );
  },

  fetchInviteLink: async (groupId) => {
    const t = get().tokens[groupId];
    const curUserId = get().currentUser?.id;
    const personId = t?.personId || curUserId;
    if (isTokenForUser(t, curUserId, true) && personId) {
      if (!navigator.onLine) {
        throw new Error("Reconnect to copy the invite link");
      }
      const res = await queryClient.fetchQuery({
        queryKey: queryKeys.groupInvite(groupId),
        queryFn: () => api.getInviteSecret(groupId, personId, generateNonce()),
      });
      return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
    }
    const cached =
      (!t?.keyRegistered ? t?.groupSecret : undefined) ||
      readGuestSecret(groupId);
    if (cached) {
      return `${window.location.origin}/?group=${groupId}&secret=${cached}`;
    }
    return `${window.location.origin}/?group=${groupId}`;
  },

  getInviteExpiry: (groupId) =>
    queryClient.getQueryData<{ expiresAt?: string | null }>(
      queryKeys.groupInvite(groupId)
    )?.expiresAt ?? null,

  sendMemberInvite: async (groupId, targetPersonId, targetName) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Only verified group members can send invite links.");
    }
    if (!navigator.onLine) {
      throw new Error("Reconnect to send a new invite link");
    }
    let res: Awaited<ReturnType<typeof api.inviteMember>>;
    try {
      res = await api.inviteMember(
        groupId,
        targetPersonId,
        personId,
        generateNonce()
      );
    } catch (err) {
      // Any member can re-issue, but only a few times per hour per invitee.
      if (getEmailErrorCode(err) === "INVITE_REISSUE_RATE_LIMITED") {
        throw new Error(describeEmailError(err));
      }
      throw err;
    }
    if (!res.claimToken) {
      get().pushToast(
        res.message ||
          `${targetName} can unlock this group from their own device.`,
        "info"
      );
      return { copied: false, expiresAt: null, issued: false };
    }
    const inv = await queryClient.fetchQuery({
      queryKey: queryKeys.groupInvite(groupId),
      queryFn: () =>
        api.getInviteSecret(groupId, personId, generateNonce()),
      staleTime: 0,
    });
    const url = `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&claim=${res.claimToken}`;
    const copied = await copyToClipboard(url);
    const expiry = formatLinkExpiry(res.expiresAt);
    get().pushToast(
      copied
        ? `New invite link for ${targetName} copied${expiry ? ` — ${expiry.toLowerCase()}` : ""}`
        : "Could not copy the invite link automatically",
      copied ? "success" : "error"
    );
    return { copied, expiresAt: res.expiresAt, issued: true };
  },

  rotateInviteLink: async (groupId) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error(
        "Only verified group members can reset the invite link."
      );
    }
    const res = await api.rotateInviteSecret(
      groupId,
      personId,
      generateNonce()
    );
    queryClient.setQueryData(queryKeys.groupInvite(groupId), res);
    get().pushToast("Invite link reset — old links invalidated", "success");
    return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
  },

  kickMember: async (groupId, targetPersonId) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to remove a member.");
    }
    const t = get().tokens[groupId];
    const ownerId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !ownerId) {
      throw new Error("Only the group owner can remove members.");
    }
    await api.kickGroupMember(
      groupId,
      targetPersonId,
      ownerId,
      generateNonce()
    );
    get().pushToast("Member removed from group", "info");
    await Promise.all([
      invalidateGroupQueries(groupId),
      invalidateUserGroups(get().currentUser?.id),
    ]);
  },
});
