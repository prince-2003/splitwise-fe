import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  api,
  ApiError,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawUserGroup,
} from "@/core/apiClient";
import { inferCategory } from "@/core/categories";
import {
  bindAccountKeyToGroup,
  clearAllDeviceKeys,
  exportAccountPublicKeyJwk,
  generateNonce,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  getDeviceLabel,
  hasAccountKey,
  prepareGroupKeyForRegistration,
} from "@/core/deviceAuth";
import {
  clearPersistedQueryCache,
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { STORAGE_KEYS } from "@/core/storageConstants";
import type {
  Group,
  GroupTokens,
  IncomingApprovalRequest,
  LinkedDevice,
  NavSection,
  Person,
  QueuedMutation,
  SyncConflict,
  ToastMessage,
} from "@/core/types";

export { inferCategory };
export type { NavSection };

export interface PendingApproval {
  requestId: string;
  code: string;
  pollToken?: string;
}

export type ApprovalStatus = "waiting" | "expired" | "denied" | "no_device";

export type IncomingApproval = IncomingApprovalRequest;

export function purgeForeignSessionTokens(
  tokens: Record<string, GroupTokens>,
  targetUserId?: string | null
): Record<string, GroupTokens> {
  if (!targetUserId) return {};
  const cleaned: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(tokens)) {
    if (tok && tok.personId === targetUserId) {
      cleaned[gid] = tok;
    }
  }
  return cleaned;
}

export function isTokenForUser(
  t: GroupTokens | undefined,
  personId?: string | null,
  requireKey = false
): boolean {
  if (!t || !personId) return false;
  if (t.personId !== personId) return false;
  if (requireKey) return !!t.keyRegistered;
  return !!t.keyRegistered || !!t.groupSecret;
}

export function hasTrustedAccountToken(
  tokens: Record<string, GroupTokens>,
  personId?: string | null,
  accountKeyReady = false,
  accountKeyTrusted = false
): boolean {
  if (!personId) return false;
  const userRegistered = Object.values(tokens).filter(
    (t) => t.personId === personId && !!t.keyRegistered
  );
  if (userRegistered.some((t) => t.trustedForAccount !== false)) {
    return true;
  }
  if (userRegistered.length === 0 && accountKeyReady && accountKeyTrusted) {
    return true;
  }
  return false;
}

export function getActiveVerifiedToken(
  groups: Group[],
  tokens: Record<string, GroupTokens>,
  personId?: string | null
): [string, GroupTokens] | undefined {
  if (!personId) return undefined;
  const activeIds = new Set(groups.map((g) => g.id));
  return Object.entries(tokens).find(
    ([gid, t]) =>
      activeIds.has(gid) && !!t.keyRegistered && t.personId === personId
  );
}

function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  return err instanceof TypeError;
}

function getCachedUserGroups(userId: string): RawUserGroup[] {
  return (
    queryClient.getQueryData<RawUserGroup[]>(queryKeys.userGroups(userId)) ?? []
  );
}

export interface AppStore {
  currentUser: Person | null;
  accountKeyTrusted: boolean;
  accountKeyOwnerEmail: string | null;
  tokens: Record<string, GroupTokens>;
  pendingQueue: QueuedMutation[];
  conflicts: SyncConflict[];

  activeNav: NavSection;
  activeGroupId: string | null;
  simplifyDebts: boolean;
  isSyncingQueue: boolean;
  syncingGroupIds: string[];
  isOnline: boolean;
  toasts: ToastMessage[];

  pendingApprovalRequest: PendingApproval | null;
  approvalStatus: ApprovalStatus | null;
  accountPairingCache: {
    userId: string;
    url: string;
    expiresAt: number;
  } | null;

  setActiveNav: (nav: NavSection, groupId?: string | null) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleSimplifyDebts: () => void;

  loginUser: (name: string, email: string) => Promise<void>;
  renameCurrentUser: (name: string) => Promise<void>;
  logoutUser: () => void;
  switchAccountCleanly: () => Promise<void>;
  setGroupTokens: (groupId: string, tokens: Partial<GroupTokens>) => void;
  pruneRemovedGroupTokens: (serverGroupIds: string[]) => void;

  flushQueue: () => Promise<void>;
  openInviteGroup: (
    groupId: string,
    groupSecret?: string,
    claimToken?: string,
    linkToken?: string
  ) => Promise<boolean>;
  joinGroupViaInvite: (
    groupId: string,
    name: string,
    email: string
  ) => Promise<void>;

  addExpense: (payload: {
    groupId: string;
    title: string;
    amount: number;
    paidBy: string;
    splits: { personId: string; share: number }[];
  }) => Promise<void>;

  updateExpense: (
    groupId: string,
    expenseId: string,
    payload: {
      title: string;
      amount: number;
      paidBy: string;
      splits: { personId: string; share: number }[];
    }
  ) => Promise<void>;

  deleteExpense: (groupId: string, expenseId: string) => Promise<void>;

  recordSettlement: (payload: {
    groupId: string;
    from: string;
    to: string;
    amount: number;
    note?: string;
  }) => Promise<void>;

  voidSettlement: (groupId: string, settlementId: string) => Promise<void>;
  transferOwnership: (groupId: string, newOwnerId: string) => Promise<void>;

  createGroup: (payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) => Promise<string>;

  addFriend: (name: string, email: string) => Promise<void>;
  ensureDirectGroup: (friendId: string, friendHint?: Person) => Promise<string>;
  addMemberToGroup: (
    groupId: string,
    name: string,
    email: string
  ) => Promise<void>;
  resolveConflict: (
    conflictId: string,
    action: "recreate" | "overwrite" | "discard"
  ) => Promise<void>;
  fetchInviteLink: (groupId: string) => Promise<string>;
  rotateInviteLink: (groupId: string) => Promise<string>;
  generateDeviceLinkUrl: (groupId: string) => Promise<string>;
  fetchMyDevices: (groupId: string) => Promise<LinkedDevice[]>;
  revokeDevice: (groupId: string, kid: string) => Promise<void>;
  generateMemberRecoveryUrl: (
    groupId: string,
    targetPersonId: string
  ) => Promise<string>;
  kickMember: (groupId: string, targetPersonId: string) => Promise<void>;
  fetchAccountDevices: () => Promise<LinkedDevice[]>;
  revokeAccountDevice: (kid: string) => Promise<void>;
  unlockWithLinkUrl: (rawUrl: string) => Promise<void>;
  dismissOutgoingApproval: () => void;
  resendOutgoingApproval: () => Promise<void>;
  pollOutgoingApproval: () => Promise<void>;
  applyApprovedGroups: (
    groups: { groupId: string; groupSecret: string }[]
  ) => Promise<void>;
  handleApprovalOutcome: (status: "denied" | "expired") => void;
  setIncomingApprovals: (list: IncomingApproval[], replay?: boolean) => void;
  checkIncomingApprovals: () => Promise<void>;
  respondIncomingApproval: (
    requestId: string,
    action: "approve" | "deny"
  ) => Promise<void>;
  handleDeviceRevoked: (revokedKid?: string, force?: boolean) => Promise<void>;
  handleGroupKicked: (groupId: string) => void;
  generateAccountLinkUrl: () => Promise<string>;
  fetchAccountPairingLink: (
    forceRefresh?: boolean
  ) => Promise<{ url: string; expiresAt: number }>;
  completeAccountLink: (accountLinkToken: string) => Promise<void>;
  hydrateRecoveredSession: (payload: {
    person: { _id: string; name: string; email: string };
    groups: { groupId: string; groupSecret: string }[];
    toastMessage?: string;
  }) => Promise<void>;

  pushToast: (message: string, type?: ToastMessage["type"]) => void;
  dismissToast: (id: string) => void;
}

const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const PAIRING_LINK_TTL_MS = 5 * 60 * 1000;

const directGroupInFlight = new Map<string, Promise<string>>();
let pairingInFlight: {
  userId: string;
  seq: number;
  promise: Promise<{ url: string; expiresAt: number }>;
} | null = null;
let pairingRequestSeq = 0;

function clearPairingInFlight() {
  pairingInFlight = null;
  pairingRequestSeq += 1;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      currentUser: null,
      accountKeyTrusted: false,
      accountKeyOwnerEmail: null,
      tokens: {},
      pendingQueue: [],
      conflicts: [],

      activeNav: "dashboard",
      activeGroupId: null,
      simplifyDebts: true,
      isSyncingQueue: false,
      syncingGroupIds: [],
      isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
      toasts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
      accountPairingCache: null,

      setActiveNav: (nav, groupId = null) =>
        set({ activeNav: nav, activeGroupId: groupId }),

      setOnlineStatus: (online) => {
        const wasOffline = !get().isOnline;
        set({ isOnline: online });
        if (online) {
          if (wasOffline) {
            get().pushToast("Back online — syncing changes...", "info");
          }
          if (wasOffline || get().pendingQueue.length > 0) {
            void get().flushQueue();
          }
        } else if (!wasOffline) {
          get().pushToast("You are offline — changes will queue locally", "info");
        }
      },

      toggleSimplifyDebts: () =>
        set((s) => ({ simplifyDebts: !s.simplifyDebts })),

      setGroupTokens: (groupId, patch) =>
        set((s) => {
          const prev = s.tokens[groupId] ?? {
            groupSecret: "",
            keyRegistered: false,
          };
          const trustedForAccount =
            patch.trustedForAccount ?? prev.trustedForAccount;
          return {
            tokens: {
              ...s.tokens,
              [groupId]: {
                groupSecret: patch.groupSecret ?? prev.groupSecret,
                keyRegistered: patch.keyRegistered ?? prev.keyRegistered,
                personId: patch.personId ?? prev.personId,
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
          label
        );
        const switchedAccount = !!prevUserId && prevUserId !== u._id;
        if (switchedAccount) {
          clearPersistedQueryCache();
          clearPairingInFlight();
        }
        const scopedTokens = purgeForeignSessionTokens(get().tokens, u._id);
        const hasExistingTrustedToken = Object.values(scopedTokens).some(
          (t) =>
            t.personId === u._id &&
            !!t.keyRegistered &&
            t.trustedForAccount !== false
        );
        set((s) => ({
          currentUser: { id: u._id, name: u.name, email: u.email },
          accountKeyTrusted: !!u.keyRegistered || hasExistingTrustedToken,
          accountKeyOwnerEmail: u.email.trim().toLowerCase(),
          tokens: scopedTokens,
          ...(s.accountPairingCache && s.accountPairingCache.userId !== u._id
            ? { accountPairingCache: null }
            : {}),
          ...(switchedAccount
            ? {
                pendingQueue: [],
                conflicts: [],
                pendingApprovalRequest: null,
                approvalStatus: null,
                accountPairingCache: null,
                activeNav: "dashboard" as const,
                activeGroupId: null,
              }
            : {}),
        }));
        get().pushToast(`Signed in as ${u.name}`, "success");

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
          const res = await api.requestDeviceApproval(u.email, pubJwk, label);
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
            set({
            accountKeyTrusted: true,
            accountKeyOwnerEmail: get().currentUser?.email?.trim().toLowerCase() ?? null,
          });
            await queryClient.fetchQuery({
              queryKey: queryKeys.userGroups(u._id),
              queryFn: () => api.getUserGroups(u._id, generateNonce()),
            });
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
        const entry = getActiveVerifiedToken(
          mappedGroups,
          get().tokens,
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

      logoutUser: () => {
        clearPairingInFlight();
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
            tokens: retainedTokens,
            pendingQueue: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            accountPairingCache: null,
            activeNav: "dashboard",
            activeGroupId: null,
          };
        });
        clearPersistedQueryCache();
        get().pushToast("Signed out", "info");
      },

      switchAccountCleanly: async () => {
        clearPairingInFlight();
        set({
          currentUser: null,
          accountKeyTrusted: false,
          accountKeyOwnerEmail: null,
          tokens: {},
          pendingQueue: [],
          conflicts: [],
          pendingApprovalRequest: null,
          approvalStatus: null,
          accountPairingCache: null,
          activeNav: "dashboard",
          activeGroupId: null,
        });
        clearPersistedQueryCache();
        await clearAllDeviceKeys();
      },

      flushQueue: async () => {
        if (get().isSyncingQueue || !navigator.onLine) return;
        const queue = [...get().pendingQueue];
        if (queue.length === 0) return;

        const syncingIds = Array.from(new Set(queue.map((q) => q.groupId)));
        set({ isSyncingQueue: true, syncingGroupIds: syncingIds });
        const tempIdMap: Record<string, string> = {};
        const touchedGroups = new Set<string>();
        let syncedCount = 0;

        try {
          for (const item of queue) {
            const t = get().tokens[item.groupId];
            const personId = t?.personId || get().currentUser?.id;
            if (!t?.keyRegistered || !personId) {
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              continue;
            }

            try {
              if (item.type === "ADD_EXPENSE") {
                const created = await api.addExpense(
                  item.groupId,
                  item.payload,
                  personId,
                  item.nonce
                );
                if (created?._id) {
                  tempIdMap[item.tempId] = created._id;
                }
              } else if (item.type === "UPDATE_EXPENSE") {
                const realId = tempIdMap[item.expenseId] ?? item.expenseId;
                await api.updateExpense(
                  item.groupId,
                  realId,
                  item.payload,
                  personId,
                  item.nonce
                );
              } else if (item.type === "DELETE_EXPENSE") {
                const realId = tempIdMap[item.expenseId] ?? item.expenseId;
                await api.deleteExpense(
                  item.groupId,
                  realId,
                  personId,
                  item.nonce,
                  item.expectedVersion
                );
              } else if (item.type === "RECORD_SETTLEMENT") {
                await api.recordSettlement(
                  item.groupId,
                  item.payload,
                  personId,
                  item.nonce
                );
              }

              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              touchedGroups.add(item.groupId);
              syncedCount++;
            } catch (err) {
              if (isNetworkError(err)) {
                break;
              }
              if (
                err instanceof ApiError &&
                (err.status === 400 || err.status === 404 || err.status === 409)
              ) {
                if (
                  item.type === "UPDATE_EXPENSE" &&
                  (err.status === 409 || err.status === 404)
                ) {
                  const reason: SyncConflict["reason"] =
                    err.data?.reason === "deleted"
                      ? "deleted"
                      : err.data?.reason === "version_mismatch"
                      ? "version_mismatch"
                      : "not_found";
                  const currentVersion =
                    typeof err.data?.currentVersion === "number"
                      ? err.data.currentVersion
                      : undefined;
                  set((s) => ({
                    pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
                    conflicts: [
                      ...s.conflicts,
                      {
                        id: uid("cnf"),
                        mutationType: "UPDATE_EXPENSE",
                        groupId: item.groupId,
                        expenseId: item.expenseId,
                        reason,
                        message: err.message,
                        localPayload: {
                          description: item.payload.description,
                          amount: item.payload.amount,
                          paid_by: item.payload.paid_by,
                          split_details: item.payload.split_details,
                        },
                        currentVersion,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                } else if (item.type === "RECORD_SETTLEMENT") {
                  set((s) => ({
                    pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
                    conflicts: [
                      ...s.conflicts,
                      {
                        id: uid("cnf"),
                        mutationType: "RECORD_SETTLEMENT",
                        groupId: item.groupId,
                        settlementTo: item.payload.to,
                        settlementNote: item.payload.note,
                        reason: "validation_rejected",
                        message: err.message,
                        localPayload: {
                          description: item.payload.note
                            ? `Settlement (${item.payload.note})`
                            : "Settlement",
                          amount: item.payload.amount,
                          paid_by: item.from || personId,
                          split_details: [
                            { id: item.payload.to, share: item.payload.amount },
                          ],
                        },
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                } else if (item.type === "DELETE_EXPENSE") {
                  const currentVersion =
                    typeof err.data?.currentVersion === "number"
                      ? err.data.currentVersion
                      : undefined;
                  set((s) => ({
                    pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
                    conflicts: [
                      ...s.conflicts,
                      {
                        id: uid("cnf"),
                        mutationType: "DELETE_EXPENSE",
                        groupId: item.groupId,
                        expenseId: item.expenseId,
                        reason:
                          err.status === 409
                            ? "version_mismatch"
                            : "validation_rejected",
                        message: err.message,
                        localPayload: {
                          description: "Delete expense",
                          amount: 0,
                          paid_by: personId,
                          split_details: [],
                        },
                        currentVersion,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                } else {
                  const payload = item.payload;
                  set((s) => ({
                    pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
                    conflicts: [
                      ...s.conflicts,
                      {
                        id: uid("cnf"),
                        mutationType: item.type,
                        groupId: item.groupId,
                        expenseId:
                          item.type === "UPDATE_EXPENSE"
                            ? item.expenseId
                            : undefined,
                        reason: "validation_rejected",
                        message: err.message,
                        localPayload: {
                          description: payload.description,
                          amount: payload.amount,
                          paid_by: payload.paid_by,
                          split_details: payload.split_details,
                        },
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  }));
                }
                get().pushToast("Sync conflict needs your review", "error");
                continue;
              }
              if (err instanceof ApiError && err.status >= 500) {
                break;
              }
              if (err instanceof ApiError && err.status === 403) {
                get().setGroupTokens(item.groupId, { keyRegistered: false });
                void invalidateUserGroups(get().currentUser?.id);
              }
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              get().pushToast(
                err instanceof Error ? `Sync skipped: ${err.message}` : "Sync error",
                "error"
              );
            }
          }
        } finally {
          set({ isSyncingQueue: false, syncingGroupIds: [] });
        }

        if (syncedCount > 0) {
          get().pushToast(
            `Synced ${syncedCount} offline ${syncedCount === 1 ? "change" : "changes"}`,
            "success"
          );
          await Promise.all([
            ...Array.from(touchedGroups).map((gid) => invalidateGroupQueries(gid)),
            invalidateUserGroups(get().currentUser?.id),
          ]);
        }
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
          const activeSecret =
            groupSecret ||
            (isTokenForUser(existingTok, curUserId)
              ? existingTok?.groupSecret
              : undefined);
          let claimedPersonId: string | undefined;

          if (linkToken && activeSecret) {
            try {
              const prevUserId = get().currentUser?.id;
              const pubJwk = await prepareGroupKeyForRegistration(groupId);
              const linked = await api.completeDeviceLink(
                groupId,
                linkToken,
                activeSecret,
                pubJwk,
                getDeviceLabel()
              );
              const switchedAccount = !!prevUserId && prevUserId !== linked.person._id;
              if (switchedAccount) {
                clearPersistedQueryCache();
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
                      conflicts: [],
                      pendingApprovalRequest: null,
                      approvalStatus: null,
                      accountPairingCache: null,
                    }
                  : {}),
              }));
              get().setGroupTokens(groupId, {
                groupSecret: activeSecret,
                keyRegistered: true,
                trustedForAccount: linked.trustedForAccount ?? false,
                personId: linked.personId,
              });
              get().pushToast(
                `Device linked as ${linked.person.name}`,
                "success"
              );
            } catch (err) {
              get().pushToast(
                err instanceof Error
                  ? err.message
                  : "Device link expired or invalid",
                "error"
              );
              return false;
            }
          } else if (claimToken && activeSecret) {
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
                clearPersistedQueryCache();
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
                  conflicts: [],
                  pendingApprovalRequest: null,
                  approvalStatus: null,
                  accountPairingCache: null,
                }));
              }
              get().setGroupTokens(groupId, {
                groupSecret: activeSecret,
                keyRegistered: true,
                trustedForAccount: claimed.trustedForAccount ?? true,
                personId: claimed.personId,
              });
              get().pushToast("Invite accepted — you're ready to go", "success");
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
        const secret = get().tokens[groupId]?.groupSecret;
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
              m.email?.trim().toLowerCase() !== trimmedEmail.toLowerCase()
          );
          if (dup) {
            throw new Error(
              `A member named "${trimmedName}" is already in this group. Please use a distinct name.`
            );
          }
        }

        const pubJwk = await prepareGroupKeyForRegistration(groupId);
        const joined = await api.joinGroup(
          groupId,
          {
            name: trimmedName,
            email: trimmedEmail,
            publicKeyJwk: pubJwk,
            deviceLabel: getDeviceLabel(),
          },
          secret
        );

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
          clearPersistedQueryCache();
        }
        set((s) => ({
          currentUser: userObj,
          accountKeyTrusted: joined.trustedForAccount ?? true,
          accountKeyOwnerEmail: userObj.email.trim().toLowerCase(),
          ...(switchedAccount
            ? {
                tokens: purgeForeignSessionTokens(s.tokens, personId),
                pendingQueue: [],
                conflicts: [],
                pendingApprovalRequest: null,
                approvalStatus: null,
              }
            : {}),
        }));
        get().setGroupTokens(groupId, {
          groupSecret: secret,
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

      addExpense: async ({ groupId, title, amount, paidBy, splits }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Join the group via its invite link before adding expenses.",
            "error"
          );
          throw new Error("Please join the group first.");
        }

        const nonce = generateNonce();
        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          const tempId = uid("offline_exp");
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "ADD_EXPENSE",
                tempId,
                groupId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Saved offline — will sync when online", "info");
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.addExpense(groupId, apiPayload, personId, nonce);
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense added", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      updateExpense: async (
        groupId,
        expenseId,
        { title, amount, paidBy, splits }
      ) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the person who paid can edit this expense.",
            "error"
          );
          throw new Error("Only the person who paid can edit this expense.");
        }

        const cachedExps = unwrapPaginated(
          queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
            queryKeys.groupExpenses(groupId)
          )
        ).items;
        const existingExp = cachedExps.find((e) => e._id === expenseId);
        const nonce = generateNonce();
        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          expectedVersion: existingExp?.version ?? 1,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "UPDATE_EXPENSE",
                groupId,
                expenseId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Edit saved offline — will sync when online", "info");
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.updateExpense(
            groupId,
            expenseId,
            apiPayload,
            personId,
            nonce
          );
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense updated", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      deleteExpense: async (groupId, expenseId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the person who paid can delete this expense.",
            "error"
          );
          return;
        }

        const cachedExp = unwrapPaginated(
          queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
            queryKeys.groupExpenses(groupId)
          )
        ).items.find((e) => e._id === expenseId);
        const expectedVersion = cachedExp?.version;

        const nonce = generateNonce();
        const queueOffline = () => {
          set((s) => {
            if (expenseId.startsWith("offline_")) {
              return {
                pendingQueue: s.pendingQueue.filter(
                  (q) =>
                    !(
                      (q.type === "ADD_EXPENSE" && q.tempId === expenseId) ||
                      (q.type === "UPDATE_EXPENSE" && q.expenseId === expenseId)
                    )
                ),
              };
            }
            return {
              pendingQueue: [
                ...s.pendingQueue,
                {
                  id: uid("q"),
                  nonce,
                  type: "DELETE_EXPENSE",
                  groupId,
                  expenseId,
                  expectedVersion,
                  createdAt: new Date().toISOString(),
                },
              ],
            };
          });
          get().pushToast("Deleted offline — will sync when online", "info");
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.deleteExpense(
            groupId,
            expenseId,
            personId,
            nonce,
            expectedVersion
          );
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense deleted", "info");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          get().pushToast(
            err instanceof Error ? err.message : "Failed to delete expense",
            "error"
          );
        }
      },

      recordSettlement: async ({ groupId, from, to, amount, note }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Please join the group first before settling up.",
            "error"
          );
          throw new Error("Please join the group first.");
        }

        const nonce = generateNonce();
        const queueOffline = () => {
          const tempId = uid("offline_stl");
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "RECORD_SETTLEMENT",
                tempId,
                groupId,
                from,
                payload: { to, amount, note },
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast(
            "Settlement saved offline — will sync when online",
            "info"
          );
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.recordSettlement(
            groupId,
            { to, amount, note },
            personId,
            nonce
          );
          await invalidateGroupQueries(groupId);
          get().pushToast("Marked as settled", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      voidSettlement: async (groupId, settlementId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to void a settlement.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.voidSettlement(
          groupId,
          settlementId,
          personId,
          generateNonce()
        );
        await invalidateGroupQueries(groupId);
        get().pushToast("Settlement voided", "info");
      },

      createGroup: async ({ name, category, members }) => {
        const res = await api.createGroup({ name, category, members });
        const groupId = res.group._id;
        const userId = get().currentUser?.id;

        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });

        const myClaim = userId ? res.claimTokens[userId] : undefined;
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
          set({
            accountKeyTrusted: true,
            accountKeyOwnerEmail: get().currentUser?.email?.trim().toLowerCase() ?? null,
          });
        }

        await Promise.all([
          invalidateUserGroups(userId),
          invalidateGroupQueries(groupId),
        ]);
        set({ activeNav: "group", activeGroupId: groupId });
        get().pushToast(`Group "${name}" created`, "success");
        return groupId;
      },

      ensureDirectGroup: async (friendId) => {
        const me = get().currentUser;
        if (!me) throw new Error("Please sign in first.");
        if (!friendId) throw new Error("Friend not found.");
        if (friendId === me.id) {
          throw new Error("You cannot split with yourself.");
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
          if (!Array.isArray(g.members) || g.members.length !== 2) return false;
          if (!isTokenForUser(get().tokens[g._id], me.id, true)) return false;
          const ids = new Set(g.members.map((m) => m._id));
          return ids.has(me.id) && ids.has(friendId);
        };

        const candidates = Array.from(candidateMap.values());
        const existing =
          candidates.find(
            (g) => isTwoMemberDirectMatch(g) && g.category === "default"
          ) ?? candidates.find((g) => isTwoMemberDirectMatch(g));

        if (existing) {
          set({ activeNav: "group", activeGroupId: existing._id });
          return existing._id;
        }

        if (!navigator.onLine) {
          throw new Error(
            "You are offline — reconnect to open this 1-on-1 ledger."
          );
        }

        const task = (async () => {
          const res = await api.ensureDirectGroup(
            friendId,
            me.id,
            generateNonce()
          );
          const groupId = res.group._id;
          await bindAccountKeyToGroup(groupId);
          get().setGroupTokens(groupId, {
            groupSecret: res.groupSecret,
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
            let copied = false;
            if (
              typeof navigator !== "undefined" &&
              navigator.clipboard?.writeText
            ) {
              try {
                await navigator.clipboard.writeText(personalUrl);
                copied = true;
              } catch {
                copied = false;
              }
            }
            get().pushToast(
              copied ? "Personal invite link copied" : `Opened ${res.group.name}`,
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
        const p = await api.createOrFindUser(name.trim(), email.trim());
        if (p._id === me.id) {
          throw new Error("You cannot add yourself as a friend.");
        }
        await get().ensureDirectGroup(p._id, {
          id: p._id,
          name: p.name,
          email: p.email,
        });
      },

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
        const res = await api.addMemberToGroup(
          groupId,
          { name: name.trim(), email: email.trim() },
          personId,
          generateNonce()
        );
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(get().currentUser?.id),
        ]);
        if (res.claimToken && navigator.clipboard) {
          let secret = t.groupSecret;
          if (!secret) {
            try {
              const inv = await api.getInviteSecret(
                groupId,
                personId,
                generateNonce()
              );
              secret = inv.groupSecret;
              get().setGroupTokens(groupId, { groupSecret: secret });
            } catch {
              // Ignore if invite secret unavailable
            }
          }
          if (secret) {
            const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${secret}&claim=${res.claimToken}`;
            await navigator.clipboard.writeText(personalUrl).catch(() => {});
            get().pushToast(
              `${name} added — personal invite link copied`,
              "success"
            );
            return;
          }
        }
        get().pushToast(`${name} added to group`, "success");
      },

      resolveConflict: async (conflictId, action) => {
        const conflict = get().conflicts.find((c) => c.id === conflictId);
        if (!conflict) return;

        if (action === "discard") {
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
          await invalidateGroupQueries(conflict.groupId);
          get().pushToast("Conflict discarded", "info");
          return;
        }

        if (action === "recreate") {
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
          if (
            conflict.mutationType === "RECORD_SETTLEMENT" &&
            conflict.settlementTo
          ) {
            await get().recordSettlement({
              groupId: conflict.groupId,
              from: conflict.localPayload.paid_by,
              to: conflict.settlementTo,
              amount: conflict.localPayload.amount,
              note: conflict.settlementNote,
            });
            return;
          }
          await get().addExpense({
            groupId: conflict.groupId,
            title: conflict.localPayload.description,
            amount: conflict.localPayload.amount,
            paidBy: conflict.localPayload.paid_by,
            splits: conflict.localPayload.split_details.map((s) => ({
              personId: s.id,
              share: s.share,
            })),
          });
          return;
        }

        if (action === "overwrite") {
          const t = get().tokens[conflict.groupId];
          const personId = t?.personId || get().currentUser?.id;
          if (!t?.keyRegistered || !personId) return;
          const nonce = generateNonce();
          if (
            conflict.mutationType === "RECORD_SETTLEMENT" &&
            conflict.settlementTo
          ) {
            await api.recordSettlement(
              conflict.groupId,
              {
                to: conflict.settlementTo,
                amount: conflict.localPayload.amount,
                note: conflict.settlementNote,
              },
              personId,
              nonce
            );
          } else if (
            conflict.mutationType === "DELETE_EXPENSE" &&
            conflict.expenseId
          ) {
            await api.deleteExpense(
              conflict.groupId,
              conflict.expenseId,
              personId,
              nonce,
              conflict.currentVersion
            );
          } else if (
            conflict.mutationType === "ADD_EXPENSE" ||
            !conflict.expenseId
          ) {
            await api.addExpense(
              conflict.groupId,
              conflict.localPayload,
              personId,
              nonce
            );
          } else {
            await api.updateExpense(
              conflict.groupId,
              conflict.expenseId,
              {
                ...conflict.localPayload,
                expectedVersion: conflict.currentVersion,
              },
              personId,
              nonce
            );
          }
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
          await invalidateGroupQueries(conflict.groupId);
          get().pushToast("Retried offline change", "success");
        }
      },

      fetchInviteLink: async (groupId) => {
        const t = get().tokens[groupId];
        const curUserId = get().currentUser?.id;
        const personId = t?.personId || curUserId;
        if (isTokenForUser(t, curUserId, true) && personId) {
          const res = await queryClient.fetchQuery({
            queryKey: queryKeys.groupInvite(groupId),
            queryFn: () => api.getInviteSecret(groupId, personId, generateNonce()),
          });
          get().setGroupTokens(groupId, { groupSecret: res.groupSecret });
          return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
        }
        const cached = isTokenForUser(t, curUserId) ? t?.groupSecret : undefined;
        if (cached) {
          return `${window.location.origin}/?group=${groupId}&secret=${cached}`;
        }
        return `${window.location.origin}/?group=${groupId}`;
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
        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });
        queryClient.setQueryData(queryKeys.groupInvite(groupId), res);
        get().pushToast("Invite link reset — old links invalidated", "success");
        return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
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
        let secret = t.groupSecret;
        if (!secret) {
          const inv = await api.getInviteSecret(
            groupId,
            personId,
            generateNonce()
          );
          secret = inv.groupSecret;
          get().setGroupTokens(groupId, { groupSecret: secret });
        }
        return `${window.location.origin}/?group=${groupId}&secret=${secret}&link=${res.linkToken}`;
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
        let secret = t.groupSecret;
        if (!secret) {
          const inv = await api.getInviteSecret(
            groupId,
            ownerId,
            generateNonce()
          );
          secret = inv.groupSecret;
          get().setGroupTokens(groupId, { groupSecret: secret });
        }
        return `${window.location.origin}/?group=${groupId}&secret=${secret}&link=${res.linkToken}`;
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

      transferOwnership: async (groupId, newOwnerId) => {
        if (!navigator.onLine) {
          throw new Error(
            "You are offline — reconnect to transfer ownership."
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
          throw new Error("You are offline — reconnect to revoke a device.");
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
            "You are offline — reconnect to resend approval request.",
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
              `Approval code ${res.code} sent to your other device`,
              "success"
            );
          } else if (res.hasRegisteredDevices === false) {
            set({ pendingApprovalRequest: null, approvalStatus: "no_device" });
            get().pushToast(
              "No verified device found yet — open your group invite link to verify.",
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

        if (accountLink || (groupId && (claim || link))) {
          const st = get();
          if (st.currentUser && st.accountKeyTrusted) {
            await st.switchAccountCleanly();
          } else if (
            !st.currentUser &&
            !st.accountKeyOwnerEmail &&
            Object.keys(st.tokens).length === 0 &&
            (await hasAccountKey())
          ) {
            await clearAllDeviceKeys();
          }
        }

        if (accountLink) {
          await get().completeAccountLink(accountLink);
          return;
        }
        if (groupId && (secret || claim || link)) {
          await get().openInviteGroup(groupId, secret, claim, link);
          return;
        }
        throw new Error("Link is missing invite or recovery parameters.");
      },

      applyApprovedGroups: async (groups) => {
        const user = get().currentUser;
        if (!user || !get().pendingApprovalRequest) return;
        set({
          accountKeyTrusted: true,
          accountKeyOwnerEmail: user.email.trim().toLowerCase(),
          pendingApprovalRequest: null,
          approvalStatus: null,
        });
        for (const g of groups) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            groupSecret: g.groupSecret,
            keyRegistered: true,
            trustedForAccount: true,
            personId: user.id,
          });
        }
        await invalidateUserGroups(user.id);
        await Promise.all(
          groups.map((g) => invalidateGroupQueries(g.groupId))
        );
        get().pushToast("Device approved — full access unlocked", "success");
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
            "Approval code expired — tap Resend to try again",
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
            await get().applyApprovedGroups(res.groups);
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
        try {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.accountApprovals(user.id),
            exact: true,
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            void get().handleDeviceRevoked();
          }
        }
      },

      handleDeviceRevoked: async (revokedKid, force = false) => {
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
        set((s) => {
          const nextTokens = { ...s.tokens };
          for (const gid of matchedGroupIds) {
            delete nextTokens[gid];
          }
          return {
            currentUser: null,
            accountKeyTrusted: false,
            accountKeyOwnerEmail: null,
            tokens: nextTokens,
            pendingQueue: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            accountPairingCache: null,
            activeNav: "dashboard" as const,
            activeGroupId: null,
          };
        });
        await clearAllDeviceKeys();
        clearPersistedQueryCache();
        get().pushToast(
          "This device was revoked from another device. You have been signed out.",
          "error"
        );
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

      respondIncomingApproval: async (requestId, action) => {
        if (!navigator.onLine) {
          get().pushToast(
            "You are offline — reconnect to approve or deny this sign-in.",
            "error"
          );
          return;
        }
        const user = get().currentUser;
        if (!user) return;
        await api.respondToDeviceApproval(
          requestId,
          action,
          user.id,
          generateNonce()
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
            ? "New device approved"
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
          pairingInFlight &&
          pairingInFlight.userId === user.id
        ) {
          return pairingInFlight.promise;
        }

        const seq = ++pairingRequestSeq;
        const requestPromise = (async () => {
          const url = await get().generateAccountLinkUrl();
          const expiresAt = Date.now() + PAIRING_LINK_TTL_MS;
          if (get().currentUser?.id === user.id && seq === pairingRequestSeq) {
            set({
              accountPairingCache: { userId: user.id, url, expiresAt },
            });
          }
          return { url, expiresAt };
        })();

        pairingInFlight = { userId: user.id, seq, promise: requestPromise };
        try {
          return await requestPromise;
        } finally {
          if (pairingInFlight?.seq === seq) {
            pairingInFlight = null;
          }
        }
      },

      completeAccountLink: async (accountLinkToken) => {
        try {
          const pubJwk = await exportAccountPublicKeyJwk();
          const res = await api.completeAccountLink(
            accountLinkToken,
            pubJwk,
            getDeviceLabel()
          );
          await get().hydrateRecoveredSession({
            person: res.person,
            groups: res.groups,
            toastMessage: `All groups linked for ${res.person.name}`,
          });
        } catch (err) {
          get().pushToast(
            err instanceof Error
              ? err.message
              : "Account link expired or invalid",
            "error"
          );
        }
      },

      hydrateRecoveredSession: async ({ person, groups, toastMessage }) => {
        const prevUserId = get().currentUser?.id;
        const switchedAccount = !!prevUserId && prevUserId !== person._id;
        const hasForeignTokens = Object.values(get().tokens).some(
          (t) => !!t.personId && t.personId !== person._id
        );
        if (switchedAccount || hasForeignTokens) {
          clearPersistedQueryCache();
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
                conflicts: [],
                accountPairingCache: null,
                activeNav: "dashboard" as const,
                activeGroupId: null,
              }
            : {}),
        }));
        for (const g of groups) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            groupSecret: g.groupSecret,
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

      pushToast: (message, type = "success") => {
        const id = uid("toast");
        set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
        setTimeout(() => {
          get().dismissToast(id);
        }, 3200);
      },

      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: STORAGE_KEYS.ZUSTAND_STORE,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        currentUser: state.currentUser,
        accountKeyTrusted: state.accountKeyTrusted,
        accountKeyOwnerEmail: state.accountKeyOwnerEmail,
        tokens: state.tokens,
        pendingQueue: state.pendingQueue,
        conflicts: state.conflicts,
        simplifyDebts: state.simplifyDebts,
      }),
    }
  )
);
