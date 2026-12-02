import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { api, ApiError } from "@/api/client";
import {
  bindAccountKeyToGroup,
  exportAccountPublicKeyJwk,
  exportGroupPublicKeyJwk,
  generateNonce,
  getCurrentGroupKeyKid,
  getDeviceLabel,
} from "@/utils/deviceAuth";
import type {
  Expense,
  ExpenseCategory,
  Group,
  GroupTokens,
  LinkedDevice,
  Person,
  QueuedMutation,
  Settlement,
  SyncConflict,
  ToastMessage,
} from "@/types";

export type NavSection = "dashboard" | "activity" | "friends" | "group";

export function isTokenForUser(
  t: GroupTokens | undefined,
  personId?: string | null,
  requireKey = false
): boolean {
  if (!t?.groupSecret) return false;
  if (requireKey && !t.keyRegistered) return false;
  if (!personId) return false;
  return t.personId === personId;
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
      activeIds.has(gid) &&
      !!t.groupSecret &&
      !!t.keyRegistered &&
      t.personId === personId
  );
}

function inferCategory(description: string): ExpenseCategory {
  const d = description.toLowerCase();
  if (/(grocer|milk|veggie|fruit|blinkit|zepto|instamart|supermarket)/.test(d))
    return "groceries";
  if (/(bill|electric|wifi|internet|water|gas|bescom|recharge|utility)/.test(d))
    return "utilities";
  if (/(cab|uber|ola|auto|taxi|flight|train|bus|metro|petrol|fuel|scooter|bike)/.test(d))
    return "transport";
  if (/(hotel|villa|airbnb|stay|rent|room|hostel|flat)/.test(d))
    return "stay";
  if (/(movie|concert|ticket|club|party|game|netflix)/.test(d))
    return "entertainment";
  if (/(dinner|lunch|breakfast|food|coffee|biryani|pizza|drink|cafe|meal|restaurant)/.test(d))
    return "food";
  return "other";
}

function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  return err instanceof TypeError; // fetch() throws TypeError on network failure
}

interface AppStore {
  currentUser: Person | null;
  people: Person[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  tokens: Record<string, GroupTokens>;
  pendingQueue: QueuedMutation[];
  conflicts: SyncConflict[];
  groupErrors: Record<string, string>;

  activeNav: NavSection;
  activeGroupId: string | null;
  simplifyDebts: boolean;
  isLoading: boolean;
  isSyncingQueue: boolean;
  isOnline: boolean;
  toasts: ToastMessage[];

  setActiveNav: (nav: NavSection, groupId?: string | null) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleSimplifyDebts: () => void;

  loginUser: (name: string, email: string) => Promise<void>;
  renameCurrentUser: (name: string) => Promise<void>;
  logoutUser: () => void;
  setGroupTokens: (groupId: string, tokens: Partial<GroupTokens>) => void;

  syncAll: () => Promise<void>;
  flushQueue: () => Promise<void>;
  openInviteGroup: (
    groupId: string,
    groupSecret?: string,
    claimToken?: string,
    linkToken?: string
  ) => Promise<boolean>;
  joinGroupViaInvite: (groupId: string, name: string, email: string) => Promise<void>;
  claimGroupIdentity: (groupId: string, member: Person) => Promise<void>;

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

  createGroup: (payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) => Promise<string>;

  addFriend: (name: string, email: string) => Promise<void>;
  ensureDirectGroup: (friendId: string) => Promise<string>;
  addMemberToGroup: (groupId: string, name: string, email: string) => Promise<void>;
  resolveConflict: (
    conflictId: string,
    action: "recreate" | "overwrite" | "discard"
  ) => Promise<void>;
  fetchInviteLink: (groupId: string) => Promise<string>;
  rotateInviteLink: (groupId: string) => Promise<string>;
  generateDeviceLinkUrl: (groupId: string) => Promise<string>;
  fetchMyDevices: (groupId: string) => Promise<LinkedDevice[]>;
  revokeDevice: (groupId: string, kid: string) => Promise<void>;
  generateMemberRecoveryUrl: (groupId: string, targetPersonId: string) => Promise<string>;
  kickMember: (groupId: string, targetPersonId: string) => Promise<void>;
  fetchAccountDevices: () => Promise<LinkedDevice[]>;
  revokeAccountDevice: (kid: string) => Promise<void>;
  pendingApprovalRequest: { requestId: string; code: string; pollToken?: string } | null;
  approvalStatus: "waiting" | "expired" | "denied" | "no_device" | null;
  unlockWithLinkUrl: (rawUrl: string) => Promise<void>;
  incomingApprovals: { _id: string; code: string; deviceLabel: string; createdAt: string }[];
  dismissOutgoingApproval: () => void;
  resendOutgoingApproval: () => Promise<void>;
  pollOutgoingApproval: () => Promise<void>;
  applyApprovedGroups: (groups: { groupId: string; groupSecret: string }[]) => Promise<void>;
  handleApprovalOutcome: (status: "denied" | "expired") => void;
  setIncomingApprovals: (list: { _id: string; code: string; deviceLabel: string; createdAt: string }[]) => void;
  checkIncomingApprovals: () => Promise<void>;
  respondIncomingApproval: (requestId: string, action: "approve" | "deny") => Promise<void>;
  handleDeviceRevoked: (revokedKid?: string) => Promise<void>;
  handleGroupKicked: (groupId: string) => void;
  generateAccountLinkUrl: () => Promise<string>;
  completeAccountLink: (accountLinkToken: string) => Promise<void>;

  pushToast: (message: string, type?: ToastMessage["type"]) => void;
  dismissToast: (id: string) => void;
}

const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      currentUser: null,
      people: [],
      groups: [],
      expenses: [],
      settlements: [],
      tokens: {},
      pendingQueue: [],
      conflicts: [],
      groupErrors: {},

      activeNav: "dashboard",
      activeGroupId: null,
      simplifyDebts: true,
      isLoading: false,
      isSyncingQueue: false,
      isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
      toasts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
      incomingApprovals: [],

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
            get().flushQueue();
          }
        } else if (!wasOffline) {
          get().pushToast("You are offline — changes will queue locally", "info");
        }
      },

      toggleSimplifyDebts: () =>
        set((s) => ({ simplifyDebts: !s.simplifyDebts })),

      setGroupTokens: (groupId, patch) =>
        set((s) => {
          const prev = s.tokens[groupId] ?? { groupSecret: "", keyRegistered: false };
          return {
            tokens: {
              ...s.tokens,
              [groupId]: {
                groupSecret: patch.groupSecret ?? prev.groupSecret,
                keyRegistered: patch.keyRegistered ?? prev.keyRegistered,
                personId: patch.personId ?? prev.personId,
              },
            },
          };
        }),

      loginUser: async (name, email) => {
        set({ isLoading: true });
        try {
          const u = await api.createOrFindUser(name.trim(), email.trim());
          set({
            currentUser: { id: u._id, name: u.name, email: u.email },
          });
          await get().syncAll();
          get().pushToast(`Signed in as ${u.name}`, "success");

          // If this account already has registered devices elsewhere and this device lacks keys,
          // automatically send a non-blocking approval request to the user's other device.
          const currentTokens = get().tokens;
          const needsDeviceApproval = get().groups.some(
            (g) => !isTokenForUser(currentTokens[g.id], u._id, true)
          );
          if (needsDeviceApproval || get().groups.length === 0) {
            try {
              const pubJwk = await exportAccountPublicKeyJwk();
              const res = await api.requestDeviceApproval(u.email, pubJwk, getDeviceLabel());
              if (res.requiresApproval && res.requestId && res.code) {
                set({
                  pendingApprovalRequest: {
                    requestId: res.requestId,
                    code: res.code,
                    pollToken: res.pollToken,
                  },
                  approvalStatus: "waiting",
                });
              } else if (res.hasRegisteredDevices === false && needsDeviceApproval) {
                set({
                  pendingApprovalRequest: null,
                  approvalStatus: "no_device",
                });
              }
            } catch {
              // Non-blocking: never fail sign-in if approval request fails
            }
          }
        } catch (err) {
          get().pushToast(
            err instanceof Error ? err.message : "Failed to sign in",
            "error"
          );
          throw err;
        } finally {
          set({ isLoading: false });
        }
      },

      renameCurrentUser: async (name) => {
        const user = get().currentUser;
        if (!user) return;
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user.id);
        if (!entry) {
          get().pushToast(
            "Join or create a group first before updating your name.",
            "error"
          );
          return;
        }
        const [groupId, t] = entry;
        const personId = t.personId || user.id;
        const nonce = generateNonce();
        const updated = await api.updateMyName(
          groupId,
          name.trim(),
          t.groupSecret,
          personId,
          nonce
        );
        set((s) => ({
          currentUser: s.currentUser
            ? { ...s.currentUser, name: updated.name }
            : null,
          people: s.people.map((p) =>
            p.id === updated._id ? { ...p, name: updated.name } : p
          ),
        }));
        get().pushToast(`Name updated to ${updated.name}`, "success");
      },

      logoutUser: () => {
        set({
          currentUser: null,
          people: [],
          groups: [],
          expenses: [],
          settlements: [],
          pendingQueue: [],
          conflicts: [],
          pendingApprovalRequest: null,
          approvalStatus: null,
          incomingApprovals: [],
          activeNav: "dashboard",
          activeGroupId: null,
        });
        get().pushToast("Signed out", "info");
      },

      syncAll: async () => {
        const user = get().currentUser;
        if (!user || !navigator.onLine) return;

        // Always flush pending offline mutations before pulling fresh server state
        if (get().pendingQueue.length > 0) {
          await get().flushQueue();
        }

        set({ isLoading: true });
        try {
          const rawGroups = await api.getUserGroups(user.id);

          // Rebuild people fresh from current groups (never keep stale localStorage entries)
          const peopleMap = new Map<string, Person>();
          peopleMap.set(user.id, user);

          const groups: Group[] = rawGroups.map((g) => {
            for (const m of g.members) {
              if (!peopleMap.has(m._id)) {
                peopleMap.set(m._id, {
                  id: m._id,
                  name: m.name,
                  email: m.email || "",
                });
              }
            }
            return {
              id: g._id,
              name: g.name,
              category: g.category || "trip",
              memberIds: g.members.map((m) => m._id),
              createdAt: g.createdAt,
            };
          });

          // Auto-unlock any newly invited groups when this device is already verified on at least one group
          const lockedGroups = groups.filter(
            (g) => !isTokenForUser(get().tokens[g.id], user.id, true)
          );
          if (lockedGroups.length > 0) {
            const proofEntry = getActiveVerifiedToken(groups, get().tokens, user.id);
            if (proofEntry) {
              const [proofGroupId, proofToken] = proofEntry;
              const personId = proofToken.personId || user.id;
              try {
                const publicKeyJwk = await exportAccountPublicKeyJwk();
                const unlocked = await api.unlockInvitedGroups(
                  proofGroupId,
                  publicKeyJwk,
                  getDeviceLabel(),
                  proofToken.groupSecret,
                  personId,
                  generateNonce()
                );
                for (const g of unlocked.groups) {
                  const existingTok = get().tokens[g.groupId];
                  if (!isTokenForUser(existingTok, user.id, true)) {
                    await bindAccountKeyToGroup(g.groupId);
                    get().setGroupTokens(g.groupId, {
                      groupSecret: g.groupSecret,
                      keyRegistered: true,
                      personId,
                    });
                  }
                }
              } catch (unlockErr) {
                // If the proof device key was revoked on server, demote its local verified state immediately
                if (unlockErr instanceof ApiError && unlockErr.status === 403) {
                  get().setGroupTokens(proofGroupId, { keyRegistered: false });
                }
              }
            }
          }

          const nextGroupErrors: Record<string, string> = {};
          const groupDetails = await Promise.all(
            groups.map(async (g) => {
              const tok = get().tokens[g.id];
              let secret = isTokenForUser(tok, user.id) ? tok.groupSecret : undefined;
              if (!secret) {
                return { groupId: g.id, rawExps: [], rawHist: [] };
              }
              try {
                const [rawExps, rawHist] = await Promise.all([
                  api.getGroupExpenses(g.id, secret),
                  api.getSettlementHistory(g.id, secret).catch(() => []),
                ]);
                return { groupId: g.id, rawExps, rawHist };
              } catch (err) {
                // If groupSecret was rotated (e.g. after kicking another member), refresh it via ECDSA proof
                if (err instanceof ApiError && err.status === 403 && isTokenForUser(tok, user.id, true)) {
                  try {
                    const personId = tok?.personId || user.id;
                    const refreshed = await api.getInviteSecret(g.id, personId, generateNonce());
                    secret = refreshed.groupSecret;
                    get().setGroupTokens(g.id, { groupSecret: secret });
                    const [rawExps, rawHist] = await Promise.all([
                      api.getGroupExpenses(g.id, secret),
                      api.getSettlementHistory(g.id, secret).catch(() => []),
                    ]);
                    return { groupId: g.id, rawExps, rawHist };
                  } catch (refreshErr) {
                    if (refreshErr instanceof ApiError && refreshErr.status === 403) {
                      get().setGroupTokens(g.id, { keyRegistered: false });
                    }
                    nextGroupErrors[g.id] =
                      "Access to this group's expenses expired. Open a fresh invite link to restore access.";
                    return { groupId: g.id, rawExps: [], rawHist: [] };
                  }
                }
                if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
                  nextGroupErrors[g.id] =
                    err.status === 403
                      ? "Access to this group's expenses expired. Open a fresh invite link to restore access."
                      : "This group could not be found on the server.";
                }
                return { groupId: g.id, rawExps: [], rawHist: [] };
              }
            })
          );

          const expenses: Expense[] = [];
          const settlements: Settlement[] = [];

          for (const { groupId, rawExps, rawHist } of groupDetails) {
            for (const e of rawExps) {
              if (e.paid_by && !peopleMap.has(e.paid_by._id)) {
                peopleMap.set(e.paid_by._id, {
                  id: e.paid_by._id,
                  name: e.paid_by.name,
                  email: e.paid_by.email,
                });
              }
              expenses.push({
                id: e._id,
                groupId,
                title: e.description,
                amount: e.amount,
                paidBy: e.paid_by?._id ?? "",
                date: (e.createdAt || new Date().toISOString()).slice(0, 10),
                category: inferCategory(e.description),
                splitMethod: "exact",
                version: (e as any).version ?? 1,
                splits: e.split_details.map((s) => ({
                  personId: s.id,
                  name: s.name,
                  share: s.share,
                })),
                createdAt: e.createdAt,
              });
            }

            for (const st of rawHist) {
              settlements.push({
                id: st._id,
                groupId,
                from: st.from?._id ?? "",
                to: st.to?._id ?? "",
                amount: st.amount,
                date: (st.settledAt || new Date().toISOString()).slice(0, 10),
                note: st.note,
              });
            }
          }

          if (get().currentUser?.id !== user.id) return;

          const rawGroupIds = new Set(groups.map((g) => g.id));
          set((s) => {
            const removedIds = new Set(
              s.groups.filter((g) => !rawGroupIds.has(g.id)).map((g) => g.id)
            );
            const nextTokens = { ...s.tokens };
            for (const rid of removedIds) {
              delete nextTokens[rid];
            }
            const kickedActive =
              s.activeNav === "group" && s.activeGroupId && !rawGroupIds.has(s.activeGroupId);
            return {
              people: Array.from(peopleMap.values()),
              groups,
              expenses,
              settlements,
              tokens: nextTokens,
              groupErrors: nextGroupErrors,
              ...(kickedActive ? { activeNav: "dashboard" as const, activeGroupId: null } : {}),
            };
          });
        } catch (err) {
          if (!isNetworkError(err)) {
            get().pushToast(
              err instanceof Error ? err.message : "Failed to sync data",
              "error"
            );
          }
        } finally {
          set({ isLoading: false });
        }
      },

      flushQueue: async () => {
        if (get().isSyncingQueue || !navigator.onLine) return;
        const queue = [...get().pendingQueue];
        if (queue.length === 0) return;

        set({ isSyncingQueue: true });
        // Maps offline temp expense IDs -> real MongoDB _ids created during this flush
        const tempIdMap: Record<string, string> = {};
        let syncedCount = 0;

        try {
          for (const item of queue) {
            const t = get().tokens[item.groupId];
            const personId = t?.personId || get().currentUser?.id;
            if (!t?.groupSecret || !t?.keyRegistered || !personId) {
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              continue;
            }

            try {
              if (item.type === "ADD_EXPENSE") {
                const created: any = await api.addExpense(
                  item.groupId,
                  item.payload,
                  t.groupSecret,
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
                  t.groupSecret,
                  personId,
                  item.nonce
                );
              } else if (item.type === "DELETE_EXPENSE") {
                const realId = tempIdMap[item.expenseId] ?? item.expenseId;
                await api.deleteExpense(
                  item.groupId,
                  realId,
                  t.groupSecret,
                  personId,
                  item.nonce
                );
              } else if (item.type === "RECORD_SETTLEMENT") {
                await api.recordSettlement(
                  item.groupId,
                  item.payload,
                  t.groupSecret,
                  personId,
                  item.nonce
                );
              }

              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              syncedCount++;
            } catch (err) {
              if (isNetworkError(err)) {
                break;
              }
              // Park 409/404 update conflicts in conflicts[] so the user never loses offline work
              if (
                item.type === "UPDATE_EXPENSE" &&
                err instanceof ApiError &&
                (err.status === 409 || err.status === 404)
              ) {
                const reason: SyncConflict["reason"] =
                  err.data?.reason === "deleted"
                    ? "deleted"
                    : err.data?.reason === "version_mismatch"
                    ? "version_mismatch"
                    : "not_found";
                set((s) => ({
                  pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
                  conflicts: [
                    ...s.conflicts,
                    {
                      id: uid("cnf"),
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
                      currentVersion: err.data?.currentVersion,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }));
                get().pushToast("Sync conflict needs your review", "error");
                continue;
              }
              if (err instanceof ApiError && err.status >= 500) {
                break;
              }
              if (err instanceof ApiError && err.status === 403) {
                get().setGroupTokens(item.groupId, { keyRegistered: false });
                void get().syncAll();
              }
              // Non-recoverable 4xx error: drop item and notify
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              get().pushToast(
                err instanceof Error ? `Sync skipped: ${err.message}` : "Sync error",
                "error"
              );
            }
          }

          if (syncedCount > 0) {
            get().pushToast(
              `Synced ${syncedCount} offline ${syncedCount === 1 ? "change" : "changes"}`,
              "success"
            );
            // Pull clean server state
            set({ isSyncingQueue: false });
            await get().syncAll();
          }
        } finally {
          set({ isSyncingQueue: false });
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
        set({ isLoading: true });
        try {
          const existingTok = get().tokens[groupId];
          const curUserId = get().currentUser?.id;
          const activeSecret =
            groupSecret ||
            (isTokenForUser(existingTok, curUserId) ? existingTok?.groupSecret : undefined);
          let claimedPersonId: string | undefined;
          if (linkToken && activeSecret) {
            try {
              const pubJwk = await exportGroupPublicKeyJwk(groupId);
              const linked = await api.completeDeviceLink(
                groupId,
                linkToken,
                activeSecret,
                pubJwk,
                getDeviceLabel()
              );
              set({
                currentUser: {
                  id: linked.person._id,
                  name: linked.person.name,
                  email: linked.person.email,
                },
              });
              get().setGroupTokens(groupId, {
                groupSecret: activeSecret,
                keyRegistered: true,
                personId: linked.personId,
              });
              get().pushToast(`Device linked as ${linked.person.name}`, "success");
            } catch (err) {
              get().pushToast(
                err instanceof Error ? err.message : "Device link expired or invalid",
                "error"
              );
              return false;
            }
          } else if (claimToken && activeSecret) {
            try {
              const pubJwk = await exportGroupPublicKeyJwk(groupId);
              const claimed = await api.claimMemberToken(
                groupId,
                claimToken,
                activeSecret,
                pubJwk,
                getDeviceLabel()
              );
              claimedPersonId = claimed.personId;
              get().setGroupTokens(groupId, {
                groupSecret: activeSecret,
                keyRegistered: true,
                personId: claimed.personId,
              });
              get().pushToast("Invite accepted — you're ready to go", "success");
            } catch (err) {
              get().pushToast(
                err instanceof Error ? err.message : "Invite link already used or invalid",
                "error"
              );
              return false;
            }
          } else if (groupSecret) {
            get().setGroupTokens(groupId, { groupSecret });
          }

          let expLoadError: string | undefined;
          const [g, rawExps, rawHist] = await Promise.all([
            api.getGroup(groupId, activeSecret),
            api.getGroupExpenses(groupId, activeSecret).catch((err) => {
              if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
                expLoadError =
                  err.status === 403
                    ? "Access to this group's expenses expired. Open a fresh invite link to restore access."
                    : "This group could not be found on the server.";
              }
              return [];
            }),
            api.getSettlementHistory(groupId, activeSecret).catch(() => []),
          ]);

          set((s) => {
            const peopleMap = new Map(s.people.map((p) => [p.id, p]));
            for (const m of g.members) {
              const existing = peopleMap.get(m._id);
              peopleMap.set(m._id, {
                id: m._id,
                name: m.name,
                email: m.email || existing?.email || "",
              });
            }

            const newGroup: Group = {
              id: g._id,
              name: g.name,
              category: g.category || "trip",
              memberIds: g.members.map((m) => m._id),
              owner: g.owner || g.members[0]?._id,
              createdAt: g.createdAt,
            };

            const otherGroups = s.groups.filter((x) => x.id !== g._id);
            const otherExps = s.expenses.filter((x) => x.groupId !== g._id);
            const otherSets = s.settlements.filter((x) => x.groupId !== g._id);

            const mappedExps: Expense[] = rawExps.map((e) => ({
              id: e._id,
              groupId: g._id,
              title: e.description,
              amount: e.amount,
              paidBy: e.paid_by?._id ?? "",
              date: (e.createdAt || new Date().toISOString()).slice(0, 10),
              category: inferCategory(e.description),
              splitMethod: "exact",
              version: e.version ?? 1,
              splits: e.split_details.map((sp) => ({
                personId: sp.id,
                name: sp.name,
                share: sp.share,
              })),
              createdAt: e.createdAt,
            }));

            const mappedSets: Settlement[] = rawHist.map((st) => ({
              id: st._id,
              groupId: g._id,
              from: st.from?._id ?? "",
              to: st.to?._id ?? "",
              amount: st.amount,
              date: (st.settledAt || new Date().toISOString()).slice(0, 10),
              note: st.note,
            }));

            const claimedMember = claimedPersonId
              ? g.members.find((m) => m._id === claimedPersonId)
              : undefined;

              return {
                ...(claimedMember
                  ? {
                      currentUser: {
                        id: claimedMember._id,
                        name: claimedMember.name,
                        email: claimedMember.email || "",
                      },
                    }
                  : {}),
                people: Array.from(peopleMap.values()),
                groups: [...otherGroups, newGroup],
                expenses: [...mappedExps, ...otherExps],
                settlements: [...mappedSets, ...otherSets],
                groupErrors: expLoadError
                  ? { ...s.groupErrors, [g._id]: expLoadError }
                  : Object.fromEntries(
                      Object.entries(s.groupErrors).filter(([k]) => k !== g._id)
                    ),
                activeNav: "group",
                activeGroupId: g._id,
              };
            });
            return true;
          } catch (err) {
            if (!isNetworkError(err)) {
              get().pushToast(
                err instanceof Error ? err.message : "Could not load group",
                "error"
              );
            }
            return false;
          } finally {
            set({ isLoading: false });
          }
        },

      joinGroupViaInvite: async (groupId, name, email) => {
        const secret = get().tokens[groupId]?.groupSecret;
        if (!secret) {
          throw new Error("Please open the group using a valid invite link.");
        }
        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        const group = get().groups.find((g) => g.id === groupId);
        if (group) {
          const dup = group.memberIds
            .map((id) => get().people.find((p) => p.id === id))
            .find(
              (p) =>
                p &&
                p.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
                p.email?.trim().toLowerCase() !== trimmedEmail.toLowerCase()
            );
          if (dup) {
            throw new Error(
              `A member named "${trimmedName}" is already in this group. Please use a distinct name.`
            );
          }
        }
        const user = await api.createOrFindUser(trimmedName, trimmedEmail);
        set({ currentUser: { id: user._id, name: user.name, email: user.email } });

        const res = await api.addMemberToGroup(
          groupId,
          { name: user.name, email: user.email },
          secret
        );
        if (res.claimToken) {
          const pubJwk = await exportGroupPublicKeyJwk(groupId);
          const claimed = await api.claimMemberToken(
            groupId,
            res.claimToken,
            secret,
            pubJwk,
            getDeviceLabel()
          );
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            personId: claimed.personId,
          });
        }
        await get().openInviteGroup(groupId, secret);
        get().pushToast(`Joined group as ${user.name}`, "success");
      },

      claimGroupIdentity: async (groupId, member) => {
        set({ currentUser: member });
        const secret = get().tokens[groupId]?.groupSecret;
        if (secret && member.email && !get().tokens[groupId]?.keyRegistered) {
          try {
            const res = await api.addMemberToGroup(
              groupId,
              { name: member.name, email: member.email },
              secret
            );
            if (res.claimToken) {
              const pubJwk = await exportGroupPublicKeyJwk(groupId);
              const claimed = await api.claimMemberToken(
                groupId,
                res.claimToken,
                secret,
                pubJwk
              );
              get().setGroupTokens(groupId, {
                keyRegistered: true,
                personId: claimed.personId,
              });
            }
          } catch {
            // Already claimed
          }
        }
        get().pushToast(`Acting as ${member.name}`, "success");
      },

      addExpense: async ({ groupId, title, amount, paidBy, splits }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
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
          const optimistic: Expense = {
            id: tempId,
            groupId,
            title,
            amount,
            paidBy,
            date: new Date().toISOString().slice(0, 10),
            category: inferCategory(title),
            splitMethod: "exact",
            splits: splits.map((s) => ({
              personId: s.personId,
              name: get().people.find((p) => p.id === s.personId)?.name,
              share: s.share,
            })),
            createdAt: new Date().toISOString(),
          };
          set((s) => ({
            expenses: [optimistic, ...s.expenses],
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
          await api.addExpense(
            groupId,
            apiPayload,
            t.groupSecret,
            personId,
            nonce
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense added", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void get().syncAll();
          }
          throw err;
        }
      },

      updateExpense: async (groupId, expenseId, { title, amount, paidBy, splits }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the person who paid can edit this expense.",
            "error"
          );
          throw new Error("Only the person who paid can edit this expense.");
        }

        const existingExp = get().expenses.find((e) => e.id === expenseId);
        const nonce = generateNonce();
        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          expectedVersion: existingExp?.version,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          set((s) => ({
            expenses: s.expenses.map((e) =>
              e.id === expenseId
                ? {
                    ...e,
                    title,
                    amount,
                    paidBy,
                    category: inferCategory(title),
                    splits: splits.map((sp) => ({
                      personId: sp.personId,
                      name: s.people.find((p) => p.id === sp.personId)?.name,
                      share: sp.share,
                    })),
                  }
                : e
            ),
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
            t.groupSecret,
            personId,
            nonce
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense updated", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void get().syncAll();
          }
          throw err;
        }
      },

      deleteExpense: async (groupId, expenseId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the person who paid can delete this expense.",
            "error"
          );
          return;
        }

        const nonce = generateNonce();
        const queueOffline = () => {
          set((s) => {
            if (expenseId.startsWith("offline_")) {
              return {
                expenses: s.expenses.filter((e) => e.id !== expenseId),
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
              expenses: s.expenses.filter((e) => e.id !== expenseId),
              pendingQueue: [
                ...s.pendingQueue,
                {
                  id: uid("q"),
                  nonce,
                  type: "DELETE_EXPENSE",
                  groupId,
                  expenseId,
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
            t.groupSecret,
            personId,
            nonce
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Expense deleted", "info");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void get().syncAll();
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
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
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
            settlements: [
              {
                id: tempId,
                groupId,
                from,
                to,
                amount,
                date: new Date().toISOString().slice(0, 10),
                note,
              },
              ...s.settlements,
            ],
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "RECORD_SETTLEMENT",
                tempId,
                groupId,
                payload: { to, amount, note },
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Settlement saved offline — will sync when online", "info");
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.recordSettlement(
            groupId,
            { to, amount, note },
            t.groupSecret,
            personId,
            nonce
          );
          await get().openInviteGroup(groupId, t.groupSecret);
          get().pushToast("Marked as settled", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void get().syncAll();
          }
          throw err;
        }
      },

      createGroup: async ({ name, category, members }) => {
        const res = await api.createGroup({ name, category, members });
        const groupId = res.group._id;
        const userId = get().currentUser?.id;

        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });

        const myClaim = userId ? res.claimTokens[userId] : undefined;
        if (myClaim) {
          const pubJwk = await exportGroupPublicKeyJwk(groupId);
          const claimed = await api.claimMemberToken(
            groupId,
            myClaim,
            res.groupSecret,
            pubJwk,
            getDeviceLabel()
          );
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            personId: claimed.personId,
          });
        }

        await get().syncAll();
        set({ activeNav: "group", activeGroupId: groupId });
        get().pushToast(`Group "${name}" created`, "success");
        return groupId;
      },

      ensureDirectGroup: async (friendId) => {
        const me = get().currentUser;
        if (!me) throw new Error("Please sign in first.");
        if (friendId === me.id) throw new Error("You cannot split with yourself.");
        const friend = get().people.find((p) => p.id === friendId);
        if (!friend) throw new Error("Friend not found.");

        const existing = get().groups.find(
          (g) =>
            g.memberIds.length === 2 &&
            g.memberIds.includes(me.id) &&
            g.memberIds.includes(friendId) &&
            !!get().tokens[g.id]?.groupSecret
        );
        if (existing) {
          set({ activeNav: "group", activeGroupId: existing.id });
          return existing.id;
        }

        const groupId = await get().createGroup({
          name: `${me.name} & ${friend.name}`,
          category: "default",
          members: [{ name: me.name, email: me.email }],
        });
        const secret = get().tokens[groupId]?.groupSecret;
        if (secret && friend.email) {
          const res = await api.addMemberToGroup(
            groupId,
            { name: friend.name, email: friend.email },
            secret
          );
          await get().openInviteGroup(groupId, secret);
          if (res.claimToken && navigator.clipboard) {
            const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${secret}&claim=${res.claimToken}`;
            await navigator.clipboard.writeText(personalUrl).catch(() => {});
            get().pushToast(
              `1-on-1 ledger created & personal link copied for ${friend.name}`,
              "success"
            );
          }
        }
        return groupId;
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
        set((s) => {
          if (s.people.some((x) => x.id === p._id)) return s;
          return {
            people: [...s.people, { id: p._id, name: p.name, email: p.email }],
          };
        });
        await get().ensureDirectGroup(p._id);
      },

      addMemberToGroup: async (groupId, name, email) => {
        const secret = get().tokens[groupId]?.groupSecret;
        if (!secret) {
          get().pushToast("Please open the group using a valid invite link to add members.", "error");
          throw new Error("Please use a valid invite link.");
        }
        const res = await api.addMemberToGroup(
          groupId,
          { name: name.trim(), email: email.trim() },
          secret
        );
        await get().openInviteGroup(groupId, secret);
        if (res.claimToken && navigator.clipboard) {
          const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${secret}&claim=${res.claimToken}`;
          await navigator.clipboard.writeText(personalUrl).catch(() => {});
          get().pushToast(`${name} added — personal invite link copied`, "success");
        } else {
          get().pushToast(`${name} added to group`, "success");
        }
      },

      resolveConflict: async (conflictId, action) => {
        const conflict = get().conflicts.find((c) => c.id === conflictId);
        if (!conflict) return;

        if (action === "discard") {
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
          await get().syncAll();
          get().pushToast("Conflict discarded", "info");
          return;
        }

        if (action === "recreate") {
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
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
          if (!t?.groupSecret || !t?.keyRegistered || !personId) return;
          const nonce = generateNonce();
          await api.updateExpense(
            conflict.groupId,
            conflict.expenseId,
            {
              ...conflict.localPayload,
              expectedVersion: conflict.currentVersion,
            },
            t.groupSecret,
            personId,
            nonce
          );
          set((s) => ({
            conflicts: s.conflicts.filter((c) => c.id !== conflictId),
          }));
          await get().openInviteGroup(conflict.groupId, t.groupSecret);
          get().pushToast("Kept your offline edit", "success");
        }
      },

      fetchInviteLink: async (groupId) => {
        const t = get().tokens[groupId];
        const curUserId = get().currentUser?.id;
        const cached = isTokenForUser(t, curUserId) ? t?.groupSecret : undefined;
        if (cached) {
          return `${window.location.origin}/?group=${groupId}&secret=${cached}`;
        }
        const personId = t?.personId || curUserId;
        if (!isTokenForUser(t, curUserId, true) || !personId) {
          return `${window.location.origin}/?group=${groupId}`;
        }
        const res = await api.getInviteSecret(groupId, personId, generateNonce());
        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });
        return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
      },

      rotateInviteLink: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Only verified group members can reset the invite link.");
        }
        const res = await api.rotateInviteSecret(groupId, personId, generateNonce());
        get().setGroupTokens(groupId, { groupSecret: res.groupSecret });
        get().pushToast("Invite link reset — old links invalidated", "success");
        return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
      },

      generateDeviceLinkUrl: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
          throw new Error("Only verified group members can link another device.");
        }
        const res = await api.createDeviceLink(
          groupId,
          t.groupSecret,
          personId,
          generateNonce()
        );
        return `${window.location.origin}/?group=${groupId}&secret=${t.groupSecret}&link=${res.linkToken}`;
      },

      fetchMyDevices: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) return [];
        return api.getMyDevices(groupId, personId, generateNonce());
      },

      revokeDevice: async (groupId, kid) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.revokeDevice(groupId, kid, t.groupSecret, personId, generateNonce());
        get().pushToast("Device revoked", "info");
      },

      generateMemberRecoveryUrl: async (groupId, targetPersonId) => {
        const t = get().tokens[groupId];
        const ownerId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !ownerId) {
          throw new Error("Only the group owner can generate a recovery link.");
        }
        const res = await api.recoverMemberDevice(
          groupId,
          targetPersonId,
          t.groupSecret,
          ownerId,
          generateNonce()
        );
        return `${window.location.origin}/?group=${groupId}&secret=${t.groupSecret}&link=${res.linkToken}`;
      },

      kickMember: async (groupId, targetPersonId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to remove a member.");
        }
        const t = get().tokens[groupId];
        const ownerId = t?.personId || get().currentUser?.id;
        if (!t?.groupSecret || !t?.keyRegistered || !ownerId) {
          throw new Error("Only the group owner can remove members.");
        }
        await api.kickGroupMember(groupId, targetPersonId, t.groupSecret, ownerId, generateNonce());
        set((s) => ({
          groups: s.groups.map((g) =>
            g.id === groupId
              ? { ...g, memberIds: g.memberIds.filter((id) => id !== targetPersonId) }
              : g
          ),
        }));
        get().pushToast("Member removed from group", "info");
        void get().syncAll();
      },

      fetchAccountDevices: async () => {
        const user = get().currentUser;
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user?.id);
        if (!user || !entry) return [];
        const [proofGroupId, t] = entry;
        const personId = t.personId || user.id;
        return api.listAccountDevices(proofGroupId, t.groupSecret, personId, generateNonce());
      },

      revokeAccountDevice: async (kid) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to revoke a device.");
        }
        const user = get().currentUser;
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user?.id);
        if (!user || !entry) {
          throw new Error("Please verify this device first.");
        }
        const [proofGroupId, t] = entry;
        const personId = t.personId || user.id;
        await api.revokeAccountDevice(proofGroupId, kid, t.groupSecret, personId, generateNonce());
        get().pushToast("Device revoked", "info");
      },

      dismissOutgoingApproval: () =>
        set({ pendingApprovalRequest: null, approvalStatus: null }),

      resendOutgoingApproval: async () => {
        const user = get().currentUser;
        if (!user) return;
        if (!navigator.onLine) {
          get().pushToast("You are offline — reconnect to resend approval request.", "error");
          return;
        }
        try {
          const pubJwk = await exportAccountPublicKeyJwk();
          const res = await api.requestDeviceApproval(user.email, pubJwk, getDeviceLabel());
          if (res.requiresApproval && res.requestId && res.code) {
            set({
              pendingApprovalRequest: {
                requestId: res.requestId,
                code: res.code,
                pollToken: res.pollToken,
              },
              approvalStatus: "waiting",
            });
            get().pushToast(`Approval code ${res.code} sent to your other device`, "success");
          } else if (res.hasRegisteredDevices === false) {
            set({ pendingApprovalRequest: null, approvalStatus: "no_device" });
            get().pushToast("No verified device found yet — open your group invite link to verify.", "info");
          } else {
            get().pushToast("No other registered device found for this account", "info");
          }
        } catch (err) {
          get().pushToast(
            err instanceof Error ? err.message : "Could not resend approval request",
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
        set({ pendingApprovalRequest: null, approvalStatus: null });
        for (const g of groups) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            groupSecret: g.groupSecret,
            keyRegistered: true,
            personId: user.id,
          });
        }
        await get().syncAll();
        get().pushToast("Device approved — full access unlocked", "success");
      },

      handleApprovalOutcome: (status) => {
        if (!get().pendingApprovalRequest) return;
        set({ pendingApprovalRequest: null, approvalStatus: status });
        if (status === "denied") {
          get().pushToast("Sign-in request was denied on your other device", "error");
        } else if (status === "expired") {
          get().pushToast("Approval code expired — tap Resend to try again", "info");
        }
      },

      setIncomingApprovals: (list) => set({ incomingApprovals: list }),

      pollOutgoingApproval: async () => {
        const req = get().pendingApprovalRequest;
        const user = get().currentUser;
        if (!req || !user || !navigator.onLine) return;
        try {
          const res = await api.getDeviceApprovalStatus(req.requestId, req.pollToken);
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
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user.id);
        if (!entry) return;
        const [proofGroupId, t] = entry;
        const personId = t.personId || user.id;
        try {
          const list = await api.listPendingDeviceApprovals(
            proofGroupId,
            t.groupSecret,
            personId,
            generateNonce()
          );
          set({ incomingApprovals: list });
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            void get().handleDeviceRevoked();
          }
        }
      },

      handleDeviceRevoked: async (revokedKid) => {
        const user = get().currentUser;
        if (!user) return;
        const currentTokens = get().tokens;
        const matchedGroupIds: string[] = [];

        if (revokedKid) {
          const accountKid = await getCurrentGroupKeyKid("__account__");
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
          // Another device was revoked, not this browser
          if (matchedGroupIds.length === 0) return;
        } else {
          for (const [gid, tok] of Object.entries(currentTokens)) {
            if (isTokenForUser(tok, user.id, true)) {
              matchedGroupIds.push(gid);
            }
          }
        }

        if (matchedGroupIds.length === 0) return;

        set((s) => {
          const nextTokens = { ...s.tokens };
          for (const gid of matchedGroupIds) {
            delete nextTokens[gid];
          }
          return {
            currentUser: null,
            people: [],
            groups: [],
            expenses: [],
            settlements: [],
            tokens: nextTokens,
            pendingQueue: [],
            conflicts: [],
            groupErrors: {},
            pendingApprovalRequest: null,
            approvalStatus: null,
            incomingApprovals: [],
            activeNav: "dashboard" as const,
            activeGroupId: null,
          };
        });
        get().pushToast(
          "This device was revoked from another device. You have been signed out.",
          "error"
        );
      },

      handleGroupKicked: (groupId) => {
        set((s) => {
          const nextTokens = { ...s.tokens };
          delete nextTokens[groupId];
          const nextErrors = { ...s.groupErrors };
          delete nextErrors[groupId];
          const kickedActive = s.activeNav === "group" && s.activeGroupId === groupId;
          return {
            groups: s.groups.filter((g) => g.id !== groupId),
            expenses: s.expenses.filter((e) => e.groupId !== groupId),
            settlements: s.settlements.filter((st) => st.groupId !== groupId),
            pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
            tokens: nextTokens,
            groupErrors: nextErrors,
            ...(kickedActive ? { activeNav: "dashboard" as const, activeGroupId: null } : {}),
          };
        });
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
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user?.id);
        if (!user || !entry) return;
        const [proofGroupId, t] = entry;
        const personId = t.personId || user.id;
        await api.respondToDeviceApproval(
          proofGroupId,
          requestId,
          action,
          t.groupSecret,
          personId,
          generateNonce()
        );
        set((s) => ({
          incomingApprovals: s.incomingApprovals.filter((r) => r._id !== requestId),
        }));
        get().pushToast(
          action === "approve" ? "New device approved" : "Sign-in request denied",
          action === "approve" ? "success" : "info"
        );
      },

      generateAccountLinkUrl: async () => {
        const user = get().currentUser;
        const entry = getActiveVerifiedToken(get().groups, get().tokens, user?.id);
        if (!user || !entry) {
          throw new Error("Join or create a group first before linking another device.");
        }
        const [proofGroupId, t] = entry;
        const personId = t.personId || user.id;
        const res = await api.createAccountLink(
          proofGroupId,
          t.groupSecret,
          personId,
          generateNonce()
        );
        return `${window.location.origin}/?accountLink=${res.accountLinkToken}`;
      },

      completeAccountLink: async (accountLinkToken) => {
        set({ isLoading: true });
        try {
          const pubJwk = await exportAccountPublicKeyJwk();
          const res = await api.completeAccountLink(
            accountLinkToken,
            pubJwk,
            getDeviceLabel()
          );
          set({
            currentUser: {
              id: res.person._id,
              name: res.person.name,
              email: res.person.email,
            },
            pendingApprovalRequest: null,
          });
          for (const g of res.groups) {
            await bindAccountKeyToGroup(g.groupId);
            get().setGroupTokens(g.groupId, {
              groupSecret: g.groupSecret,
              keyRegistered: true,
              personId: res.person._id,
            });
          }
          await get().syncAll();
          get().pushToast(`All groups linked for ${res.person.name}`, "success");
        } catch (err) {
          get().pushToast(
            err instanceof Error ? err.message : "Account link expired or invalid",
            "error"
          );
        } finally {
          set({ isLoading: false });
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
      name: "splitr-backend-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        currentUser: state.currentUser,
        people: state.people,
        groups: state.groups,
        expenses: state.expenses,
        settlements: state.settlements,
        tokens: state.tokens,
        pendingQueue: state.pendingQueue,
        conflicts: state.conflicts,
        simplifyDebts: state.simplifyDebts,
      }),
    }
  )
);
